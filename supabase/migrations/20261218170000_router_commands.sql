-- Clean-slate step 8b: the /api/admin/rush router becomes typed kernel commands.
--
-- Each cmd_* function is the whole job for one user action:
--   kernel_begin (replay) -> authorize from the RESOURCE -> existing RPC -> kernel_emit -> kernel_finish.
-- The old router decided access from the client-supplied cycle id. Here the cycle is
-- derived from the row the command names (an assignment, a group, an application, an
-- event, a round) and the client's cycle id is only checked AGAINST it: a mismatch is
-- refused with 42501, never trusted. For commands whose resource is the cycle itself
-- (create a group, set the window, ...) the cycle row is the resource.
--
-- The business logic stays in the existing RPCs, which re-check their own rules; they
-- run as the same actor inside these definers. Not changed here: set_application_status,
-- assign/unassign/reassign, the membership writers, the case-group writers and the
-- slot/grading/rubric/question/window writers take no revision or expected-status
-- argument, so those commands carry no concurrency check beyond what the RPC has
-- (hash.* pass expected_stage through; cycle.transition / round.transition already
-- carry expected_status). Event data holds ids, state names and counts only.

-- --------------------------------------------------------------- helpers

-- The cycle that owns a resource, or null when it does not exist.
create function rush.router_cycle_of(p_kind text, p_id text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cycle text;
begin
  case p_kind
    when 'cycle' then
      select c.id into v_cycle from rush.rush_cycles c where c.id = p_id;
    when 'application' then
      select a.cycle_id into v_cycle from rush.applications a where a.id = p_id;
    when 'round' then
      select r.cycle_id into v_cycle from rush.rounds r where r.id = p_id;
    when 'event' then
      select e.cycle_id into v_cycle from rush.events e where e.id = p_id;
    when 'assignment' then
      select r.cycle_id into v_cycle
      from rush.evaluation_assignments ea join rush.rounds r on r.id = ea.round_id
      where ea.id = p_id;
    when 'group' then
      select g.cycle_id into v_cycle from rush.case_groups g where g.id = p_id;
    else
      raise exception 'unknown resource kind' using errcode = '22023';
  end case;
  return v_cycle;
end;
$$;

-- Authorizes `p_capability` (or, with p_alt_capability, either of two) in the cycle that
-- owns the resource, then refuses a client cycle id that points anywhere else. Missing
-- rows, denial and a mismatch all raise the same 42501 so nothing leaks.
create function rush.router_require(
  p_capability text,
  p_kind text,
  p_id text,
  p_client_cycle text,
  p_alt_capability text default null
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cycle text := rush.router_cycle_of(p_kind, p_id);
begin
  if v_cycle is null
     or not (rush.authz_has(p_capability, v_cycle) or (p_alt_capability is not null and rush.authz_has(p_alt_capability, v_cycle)))
     or p_client_cycle is distinct from v_cycle then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v_cycle;
end;
$$;

-- A secondary resource named by a command must live in the same cycle.
create function rush.router_same_cycle(p_kind text, p_id text, p_cycle text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if rush.router_cycle_of(p_kind, p_id) is distinct from p_cycle then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- ------------------------------------------------------------ membership

create function rush.cmd_membership_grant(p_command_id uuid, p_cycle_id text, p_user_id uuid, p_role text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'membership.grant', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_user_id, p_role)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_MEMBERSHIPS', 'cycle', p_cycle_id, p_cycle_id);
  v_id := rush.grant_membership(p_user_id, v_cycle, p_role::rush.member_role);
  perform rush.kernel_emit(p_command_id, 'membership.grant', 'membership', coalesce(v_id, ''), 'membership.granted',
    jsonb_build_object('userId', p_user_id, 'role', p_role), v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_membership_set_role(p_command_id uuid, p_cycle_id text, p_user_id uuid, p_role text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'membership.set_role', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_user_id, p_role)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_MEMBERSHIPS', 'cycle', p_cycle_id, p_cycle_id);
  v_id := rush.set_membership_role(p_user_id, v_cycle, p_role::rush.member_role);
  perform rush.kernel_emit(p_command_id, 'membership.set_role', 'membership', coalesce(v_id, ''), 'membership.role_set',
    jsonb_build_object('userId', p_user_id, 'role', p_role), v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_membership_deactivate(p_command_id uuid, p_cycle_id text, p_user_id uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'membership.deactivate', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_user_id, p_reason)));
  v_cycle text;
  v_done boolean;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_MEMBERSHIPS', 'cycle', p_cycle_id, p_cycle_id);
  v_done := rush.deactivate_cycle_membership(p_user_id, v_cycle, p_reason);
  -- The reason is free text: the legacy audit row keeps it, the event does not.
  perform rush.kernel_emit(p_command_id, 'membership.deactivate', 'cycle', v_cycle, 'membership.deactivated',
    jsonb_build_object('userId', p_user_id), v_cycle);
  v_result := jsonb_build_object('id', v_done);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_membership_restore(p_command_id uuid, p_cycle_id text, p_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'membership.restore', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_user_id)));
  v_cycle text;
  v_done boolean;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_MEMBERSHIPS', 'cycle', p_cycle_id, p_cycle_id);
  v_done := rush.restore_cycle_membership(p_user_id, v_cycle);
  perform rush.kernel_emit(p_command_id, 'membership.restore', 'cycle', v_cycle, 'membership.restored',
    jsonb_build_object('userId', p_user_id), v_cycle);
  v_result := jsonb_build_object('id', v_done);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- ------------------------------------------------------------- applicants

create function rush.cmd_applicant_add(p_command_id uuid, p_cycle_id text, p_name text, p_contact text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'applicant.add', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_name, p_contact)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'cycle', p_cycle_id, p_cycle_id);
  v_id := rush.add_applicant(v_cycle, p_name, p_contact);
  perform rush.kernel_emit(p_command_id, 'applicant.add', 'application', coalesce(v_id, ''), 'applicant.added', '{}'::jsonb, v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_application_set_status(p_command_id uuid, p_cycle_id text, p_application_id text, p_status text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'application.set_status', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_application_id, p_status)));
  v_cycle text;
  v_from text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'application', p_application_id, p_cycle_id);
  -- Decision and withdrawal outcomes are a Board/Owner matter, not the committee's.
  if p_status in ('OFFERED', 'WAITLISTED', 'REJECTED', 'WITHDRAWN') and not rush.authz_has('MANAGE_CYCLE', v_cycle) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select a.status::text into v_from from rush.applications a where a.id = p_application_id;
  perform rush.set_application_status(p_application_id, p_status::rush.application_status);
  perform rush.kernel_emit(p_command_id, 'application.set_status', 'application', p_application_id, 'application.status_set',
    jsonb_build_object('from', v_from, 'to', p_status), v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_application_advance_speed_dating(p_command_id uuid, p_cycle_id text, p_application_ids text[])
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'application.advance_speed_dating', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_application_ids)));
  v_cycle text;
  v_receipt jsonb;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  if (select count(*) from rush.applications a where a.id = any (p_application_ids) and a.cycle_id = v_cycle)
     <> coalesce(array_length(p_application_ids, 1), 0) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_receipt := rush.advance_to_speed_dating(v_cycle, p_application_ids);
  perform rush.kernel_emit(p_command_id, 'application.advance_speed_dating', 'cycle', v_cycle, 'application.advanced_speed_dating',
    jsonb_build_object('applications', coalesce(array_length(p_application_ids, 1), 0)), v_cycle);
  v_result := jsonb_build_object('id', v_receipt);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- ------------------------------------------------------------ assignments

create function rush.cmd_assignment_assign(p_command_id uuid, p_cycle_id text, p_round_id text, p_application_id text, p_evaluator_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'assignment.assign', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_round_id, p_application_id, p_evaluator_id)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'round', p_round_id, p_cycle_id);
  perform rush.router_same_cycle('application', p_application_id, v_cycle);
  v_id := rush.assign_evaluator(v_cycle, p_round_id, p_application_id, p_evaluator_id);
  perform rush.kernel_emit(p_command_id, 'assignment.assign', 'assignment', coalesce(v_id, ''), 'assignment.assigned',
    jsonb_build_object('roundId', p_round_id, 'applicationId', p_application_id, 'evaluatorId', p_evaluator_id), v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_assignment_unassign(p_command_id uuid, p_cycle_id text, p_assignment_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'assignment.unassign', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_assignment_id)));
  v_cycle text;
  v_done boolean;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'assignment', p_assignment_id, p_cycle_id);
  v_done := rush.unassign_evaluator(p_assignment_id);
  perform rush.kernel_emit(p_command_id, 'assignment.unassign', 'assignment', p_assignment_id, 'assignment.unassigned', '{}'::jsonb, v_cycle);
  v_result := jsonb_build_object('id', v_done);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_assignment_reassign(p_command_id uuid, p_cycle_id text, p_assignment_id text, p_evaluator_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'assignment.reassign', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_assignment_id, p_evaluator_id)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'assignment', p_assignment_id, p_cycle_id);
  v_id := rush.reassign_evaluator(p_assignment_id, p_evaluator_id);
  perform rush.kernel_emit(p_command_id, 'assignment.reassign', 'assignment', p_assignment_id, 'assignment.reassigned',
    jsonb_build_object('evaluatorId', p_evaluator_id), v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- ----------------------------------------------------------- events, slots

create function rush.cmd_slot_create(p_command_id uuid, p_cycle_id text, p_event_id text, p_starts_at timestamptz, p_ends_at timestamptz, p_capacity integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'slot.create', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_event_id, p_starts_at, p_ends_at, p_capacity)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'event', p_event_id, p_cycle_id);
  v_id := rush.create_event_slot(p_event_id, p_starts_at, p_ends_at, p_capacity);
  perform rush.kernel_emit(p_command_id, 'slot.create', 'event_slot', coalesce(v_id, ''), 'slot.created',
    jsonb_build_object('eventId', p_event_id, 'capacity', p_capacity), v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_event_set_grading(p_command_id uuid, p_cycle_id text, p_event_id text, p_enabled boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'event.set_grading', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_event_id, p_enabled)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'event', p_event_id, p_cycle_id);
  perform rush.set_event_grading(p_event_id, p_enabled);
  perform rush.kernel_emit(p_command_id, 'event.set_grading', 'event', p_event_id, 'event.grading_set',
    jsonb_build_object('enabled', p_enabled), v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- ------------------------------------------------------------ case groups

create function rush.cmd_group_create(p_command_id uuid, p_cycle_id text, p_name text, p_prompt text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'group.create', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_name, p_prompt)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'cycle', p_cycle_id, p_cycle_id);
  v_id := rush.create_case_group(v_cycle, p_name, p_prompt);
  perform rush.kernel_emit(p_command_id, 'group.create', 'group', coalesce(v_id, ''), 'group.created', '{}'::jsonb, v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_group_form(p_command_id uuid, p_cycle_id text, p_group_size integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'group.form', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_group_size)));
  v_cycle text;
  v_count integer;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'cycle', p_cycle_id, p_cycle_id);
  v_count := rush.form_case_groups(v_cycle, p_group_size);
  perform rush.kernel_emit(p_command_id, 'group.form', 'cycle', v_cycle, 'group.formed',
    jsonb_build_object('groupSize', p_group_size, 'groups', v_count), v_cycle);
  v_result := jsonb_build_object('id', v_count);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_group_assign(p_command_id uuid, p_cycle_id text, p_group_id text, p_application_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'group.assign', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_group_id, p_application_id)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'group', p_group_id, p_cycle_id);
  perform rush.router_same_cycle('application', p_application_id, v_cycle);
  perform rush.assign_case_group(p_group_id, p_application_id);
  perform rush.kernel_emit(p_command_id, 'group.assign', 'group', p_group_id, 'group.member_assigned',
    jsonb_build_object('applicationId', p_application_id), v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_group_unassign(p_command_id uuid, p_cycle_id text, p_group_id text, p_application_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'group.unassign', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_group_id, p_application_id)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'group', p_group_id, p_cycle_id);
  perform rush.unassign_case_group(p_group_id, p_application_id);
  perform rush.kernel_emit(p_command_id, 'group.unassign', 'group', p_group_id, 'group.member_unassigned',
    jsonb_build_object('applicationId', p_application_id), v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_group_delete(p_command_id uuid, p_cycle_id text, p_group_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'group.delete', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_group_id)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'group', p_group_id, p_cycle_id);
  perform rush.delete_case_group(p_group_id);
  perform rush.kernel_emit(p_command_id, 'group.delete', 'group', p_group_id, 'group.deleted', '{}'::jsonb, v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- ------------------------------------------------------------- Hash room
-- Latency-sensitive during a live session: one receipt insert, one authorization
-- lookup, the existing RPC, one event insert, one receipt update.

create function rush.cmd_hash_set_stage(p_command_id uuid, p_cycle_id text, p_stage text, p_quorum integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'hash.set_stage', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_stage, p_quorum)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  -- Only an explicit null stage closes voting; a start request always names both.
  if p_stage is null then
    perform rush.close_hash_stage(v_cycle);
    perform rush.kernel_emit(p_command_id, 'hash.set_stage', 'cycle', v_cycle, 'hash.stage_closed', '{}'::jsonb, v_cycle);
  else
    perform rush.open_hash_stage(v_cycle, p_stage, p_quorum);
    perform rush.kernel_emit(p_command_id, 'hash.set_stage', 'cycle', v_cycle, 'hash.stage_opened',
      jsonb_build_object('stage', p_stage, 'quorum', p_quorum), v_cycle);
  end if;
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- p_operation is 'open', 'seal' or 'reveal'; the command name follows it. The final
-- stage may also be run by the decision panel (DECIDE), as before.
create function rush.cmd_hash_ballot(p_command_id uuid, p_operation text, p_cycle_id text, p_application_id text, p_stage text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_command text := 'hash.' || coalesce(p_operation, '') || '_ballot';
  v_replay jsonb;
  v_cycle text;
  v_data jsonb;
  v_result jsonb;
begin
  if p_operation is null or p_operation not in ('open', 'seal', 'reveal') then
    raise exception 'unknown ballot action' using errcode = '22023';
  end if;
  v_replay := rush.kernel_begin(p_command_id, v_command, rush.kernel_input_hash(jsonb_build_array(p_operation, p_cycle_id, p_application_id, p_stage)));
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'application', p_application_id, p_cycle_id,
    case when p_stage = 'FINAL' then 'DECIDE' else null end);
  if p_operation = 'open' then
    v_result := jsonb_build_object('id', rush.open_hash_ballot(v_cycle, p_application_id, p_stage));
  elsif p_operation = 'seal' then
    v_data := rush.seal_hash_ballot(v_cycle, p_application_id, p_stage);
    v_result := jsonb_build_object('tally', v_data);
  else
    v_data := rush.reveal_hash_ballot(v_cycle, p_application_id, p_stage);
    v_result := jsonb_build_object('tally', v_data);
  end if;
  perform rush.kernel_emit(p_command_id, v_command, 'application', p_application_id, 'hash.ballot_' || p_operation,
    jsonb_build_object('stage', p_stage), v_cycle);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- One applicant, or every revealed result when p_application_id is null.
create function rush.cmd_hash_apply_stage(p_command_id uuid, p_cycle_id text, p_stage text, p_application_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'hash.apply_stage', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_stage, p_application_id)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  if p_application_id is null then
    v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
    v_result := jsonb_build_object('id', rush.apply_stage_hash_results(v_cycle, p_stage));
    perform rush.kernel_emit(p_command_id, 'hash.apply_stage', 'cycle', v_cycle, 'hash.stage_results_applied',
      jsonb_build_object('stage', p_stage, 'applied', v_result->'id'), v_cycle);
  else
    v_cycle := rush.router_require('MANAGE_CYCLE', 'application', p_application_id, p_cycle_id);
    v_result := jsonb_build_object('id', rush.apply_stage_hash_result(p_application_id, v_cycle, p_stage));
    perform rush.kernel_emit(p_command_id, 'hash.apply_stage', 'application', p_application_id, 'hash.stage_result_applied',
      jsonb_build_object('stage', p_stage), v_cycle);
  end if;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- A null application clears the presenting cursor.
create function rush.cmd_hash_set_presenting(p_command_id uuid, p_cycle_id text, p_application_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'hash.set_presenting', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_application_id)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  if p_application_id is null then
    v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  else
    v_cycle := rush.router_require('MANAGE_CYCLE', 'application', p_application_id, p_cycle_id);
  end if;
  perform rush.set_hash_presenting(v_cycle, p_application_id);
  perform rush.kernel_emit(p_command_id, 'hash.set_presenting', 'cycle', v_cycle, 'hash.presenting_set',
    case when p_application_id is null then '{}'::jsonb else jsonb_build_object('applicationId', p_application_id) end, v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- ------------------------------------------------------- cycle & rubric setup

create function rush.cmd_cycle_set_window(p_command_id uuid, p_cycle_id text, p_opens_at timestamptz, p_closes_at timestamptz)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'cycle.set_window', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_opens_at, p_closes_at)));
  v_cycle text;
  v_receipt jsonb;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  v_receipt := rush.set_cycle_application_window(v_cycle, p_opens_at, p_closes_at);
  perform rush.kernel_emit(p_command_id, 'cycle.set_window', 'cycle', v_cycle, 'cycle.window_set',
    jsonb_build_object('opensAt', p_opens_at, 'closesAt', p_closes_at), v_cycle);
  v_result := jsonb_build_object('id', v_receipt);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_cycle_set_questions(p_command_id uuid, p_cycle_id text, p_questions jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'cycle.set_questions', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_questions)));
  v_cycle text;
  v_count integer;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  v_count := rush.set_application_questions(v_cycle, p_questions);
  perform rush.kernel_emit(p_command_id, 'cycle.set_questions', 'cycle', v_cycle, 'cycle.questions_set',
    jsonb_build_object('questions', v_count), v_cycle);
  v_result := jsonb_build_object('id', v_count);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

create function rush.cmd_rubric_set_criteria(p_command_id uuid, p_cycle_id text, p_round_id text, p_criteria jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'rubric.set_criteria', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_round_id, p_criteria)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'round', p_round_id, p_cycle_id);
  v_id := rush.set_rubric_criteria(p_round_id, p_criteria);
  perform rush.kernel_emit(p_command_id, 'rubric.set_criteria', 'round', p_round_id, 'rubric.criteria_set',
    jsonb_build_object('rubricId', v_id), v_cycle);
  v_result := jsonb_build_object('id', v_id, 'roundId', p_round_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- Owner-only on the source cycle (MANAGE_MEMBERSHIPS); clone_cycle re-checks Owner.
create function rush.cmd_cycle_clone(p_command_id uuid, p_cycle_id text, p_name text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'cycle.clone', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_name)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_MEMBERSHIPS', 'cycle', p_cycle_id, p_cycle_id);
  v_id := rush.clone_cycle(v_cycle, p_name);
  perform rush.kernel_emit(p_command_id, 'cycle.clone', 'cycle', coalesce(v_id, ''), 'cycle.cloned',
    jsonb_build_object('sourceCycleId', v_cycle), v_id);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- --------------------------------------------------------------------- grants
-- The helpers are internal to the definers. Signed-in users reach the writes only
-- through the cmd_* functions, which authorize from the resource.

revoke all on function rush.router_cycle_of(text, text) from public, anon, authenticated;
revoke all on function rush.router_require(text, text, text, text, text) from public, anon, authenticated;
revoke all on function rush.router_same_cycle(text, text, text) from public, anon, authenticated;
grant execute on function rush.router_cycle_of(text, text) to service_role;
grant execute on function rush.router_require(text, text, text, text, text) to service_role;
grant execute on function rush.router_same_cycle(text, text, text) to service_role;

do $grants$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'rush'::regnamespace
      and p.proname in (
        'cmd_membership_grant', 'cmd_membership_set_role', 'cmd_membership_deactivate', 'cmd_membership_restore',
        'cmd_applicant_add', 'cmd_application_set_status', 'cmd_application_advance_speed_dating',
        'cmd_assignment_assign', 'cmd_assignment_unassign', 'cmd_assignment_reassign',
        'cmd_slot_create', 'cmd_event_set_grading',
        'cmd_group_create', 'cmd_group_form', 'cmd_group_assign', 'cmd_group_unassign', 'cmd_group_delete',
        'cmd_hash_set_stage', 'cmd_hash_ballot', 'cmd_hash_apply_stage', 'cmd_hash_set_presenting',
        'cmd_cycle_set_window', 'cmd_cycle_set_questions', 'cmd_rubric_set_criteria', 'cmd_cycle_clone')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end
$grants$;
