-- State machines (clean-slate step 4): one table of legal moves, one writer per
-- machine, readiness enforced in the same transaction as the write.
--
--   rush.state_transitions       the legal moves, the capability each needs and
--                                the named readiness check that gates it. The UI
--                                reads this table for its hints (src/lib/workflow.ts
--                                no longer carries a copy).
--   rush.transition_cycle(...)   the ONLY writer of rush_cycles.status
--   rush.transition_round(...)   the writer of rounds.status for the Board/Owner flow
--   rush.transition_round_internal(...)  the second, internal writer: the three screening
--                                functions (commit / freeze / reset) move their APPLICATION_SCREEN
--                                round through it, checked against the 'screening_round'
--                                machine below, each move leaving an event and an audit row.
--                                Not callable by any API role. There are exactly these two
--                                writers of rounds.status; nothing else updates it.
--   rush.cycle_readiness / round_readiness   the same blocker report the writers
--                                evaluate, for the UI to show before anyone clicks.
--
-- The writers follow the kernel command shape (20261218120000): kernel_begin
-- replay, authz_require (cycle derived from the resource), status compare-and-set
-- (40001 with a JSON snapshot in DETAIL), the write, kernel_emit, kernel_finish.
-- Error contract: 42501 not allowed, 40001 stale status, P0001 rule broken (DETAIL
-- is JSON {"blockers":[...]}), 22023 bad input.
--
-- Legacy entry points stay and become thin wrappers over the writers, so there is
-- one implementation: set_round_status, set_cycle_status, archive_cycle_records.
--
-- The legacy audit_events rows (CYCLE_STATUS_CHANGED / ROUND_STATUS_CHANGED) are
-- still written beside the event_log row because cycle_archived_at,
-- cycle_export_since_close and the retention report read them. Historical
-- archived cycles are untouched: nothing here rewrites a status.
--
-- BOARD DECISION #3 (OPEN): who may archive a cycle, and whether an export must
-- come first. Until the Board decides, ONE rule applies to every entry point:
-- Owner + a recorded member-tool export since the cycle closed (the stricter of
-- the two rules that existed). To change it, edit the single CLOSED -> ARCHIVED
-- row of rush.state_transitions: set capability to 'MANAGE_CYCLE' to let the
-- Board archive, and readiness_check to null to drop the export requirement.
-- Nothing else needs to change.
--
-- Override authority (round close with unfinished work) is likewise one predicate,
-- rush.transition_override_allowed(): Owner only, the most conservative authority
-- that exists today. Widen it there.

-- ------------------------------------------------------------------ table

create table rush.state_transitions (
  machine text not null check (machine in ('cycle', 'round', 'screening_round')),
  from_state text not null,
  to_state text not null,
  capability text not null check (capability ~ '^[A-Z][A-Z_]*$'),
  -- Names a check inside rush.transition_blockers; null means no readiness gate.
  readiness_check text check (readiness_check is null or readiness_check in
    ('cycle_open', 'cycle_rounds_closed', 'export_since_close', 'round_open', 'round_close')),
  primary key (machine, from_state, to_state),
  check (from_state <> to_state)
);
alter table rush.state_transitions enable row level security;
alter table rush.state_transitions force row level security;
revoke all on table rush.state_transitions from public, anon, authenticated, service_role;
grant select on table rush.state_transitions to authenticated, service_role;
create policy state_transitions_read on rush.state_transitions for select to authenticated, service_role using (true);

-- Derived from set_cycle_status (20260821150000) and set_round_status
-- (20260914120000), which allowed exactly these moves. Both required Board or
-- Owner (MANAGE_CYCLE). Differences from those functions are the point of this
-- step and are marked.
insert into rush.state_transitions (machine, from_state, to_state, capability, readiness_check) values
  ('cycle', 'DRAFT',         'OPEN',          'MANAGE_CYCLE',       'cycle_open'),           -- new: setup readiness
  ('cycle', 'OPEN',          'IN_PROCESS',    'MANAGE_CYCLE',       null),
  ('cycle', 'IN_PROCESS',    'DECISION_LOCK', 'MANAGE_CYCLE',       'cycle_rounds_closed'),  -- was an inline check
  ('cycle', 'DECISION_LOCK', 'CLOSED',        'MANAGE_CYCLE',       null),
  -- MANAGE_MEMBERSHIPS is held only by OWNER (see authz_capability). BOARD DECISION #3.
  ('cycle', 'CLOSED',        'ARCHIVED',      'MANAGE_MEMBERSHIPS', 'export_since_close'),
  ('round', 'DRAFT',         'PUBLISHED',     'MANAGE_CYCLE',       null),
  ('round', 'PUBLISHED',     'ACTIVE',        'MANAGE_CYCLE',       'round_open'),           -- was an inline cycle-status check
  ('round', 'ACTIVE',        'FROZEN',        'MANAGE_CYCLE',       'round_close'),          -- coverage is now enforced
  ('round', 'FROZEN',        'FINALIZED',     'MANAGE_CYCLE',       null),
  ('round', 'FINALIZED',     'ARCHIVED',      'MANAGE_CYCLE',       null);

-- Moves the screening functions make on an APPLICATION_SCREEN round. They are
-- checked by rush.transition_round_internal, never offered to the UI (the Board
-- flow reads only the 'cycle' and 'round' machines) and authorized by the calling
-- function's own SCREENING_ADMINISTRATION check. Each row is one the old direct
-- UPDATEs already made: commit opens the round, freeze closes it, reset reopens it
-- for a fresh batch (reset also reaches a round the Board flow froze).
insert into rush.state_transitions (machine, from_state, to_state, capability, readiness_check) values
  ('screening_round', 'DRAFT',     'ACTIVE',    'SCREENING_ADMINISTRATION', null),  -- commit_screening_assignments
  ('screening_round', 'PUBLISHED', 'ACTIVE',    'SCREENING_ADMINISTRATION', null),  -- commit_screening_assignments
  ('screening_round', 'ACTIVE',    'FROZEN',    'SCREENING_ADMINISTRATION', null),  -- freeze_screening_batch
  ('screening_round', 'DRAFT',     'PUBLISHED', 'SCREENING_ADMINISTRATION', null),  -- reset_screening_batch
  ('screening_round', 'ACTIVE',    'PUBLISHED', 'SCREENING_ADMINISTRATION', null),  -- reset_screening_batch
  ('screening_round', 'FROZEN',    'PUBLISHED', 'SCREENING_ADMINISTRATION', null);  -- reset_screening_batch

-- Only the transition functions may change a status. The API roles have no
-- UPDATE grant except service_role (grant all), so refuse status changes made
-- directly as an API role. The transition functions are security definer and run
-- as the table owner; migrations and tests run as postgres.
create function rush.guard_status_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated', 'service_role') then
    raise exception 'status changes go through rush.transition_cycle / rush.transition_round' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger rush_cycles_status_guard
before update of status on rush.rush_cycles
for each row when (old.status is distinct from new.status)
execute function rush.guard_status_write();
create trigger rounds_status_guard
before update of status on rush.rounds
for each row when (old.status is distinct from new.status)
execute function rush.guard_status_write();
revoke all on function rush.guard_status_write() from public, anon, authenticated, service_role;

-- ------------------------------------------------------ override authority

-- THE override predicate. Owner only. Widen here (for example to
-- authz_has('MANAGE_CYCLE', p_cycle)) if the Board decides Board may override.
create function rush.transition_override_allowed(p_cycle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select rush.authz_has('MANAGE_MEMBERSHIPS', p_cycle);
$$;

-- ---------------------------------------------------------------- blockers

-- Evaluates the readiness check named by the transition row. Returns a jsonb array
-- of {code, message, severity, overridable, fix, fixId, count}. severity
-- 'blocker' stops the move; 'warning' is shown and never stops it. overridable
-- blockers can be bypassed with a reason by transition_override_allowed(). `fix`
-- is a stable key the UI maps to a page; the SQL knows no URLs.
-- Not granted to any API role: callers are the definer functions below.
create function rush.transition_blockers(p_machine text, p_id text, p_to text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_check text;
  v_cycle rush.rush_cycles%rowtype;
  v_round rush.rounds%rowtype;
  v_from text;
  v_out jsonb := '[]'::jsonb;
  v_summary jsonb;
  v_count integer;
begin
  if p_machine = 'cycle' then
    select * into v_cycle from rush.rush_cycles where id = p_id;
    v_from := v_cycle.status::text;
  else
    select * into v_round from rush.rounds where id = p_id;
    v_from := v_round.status::text;
    select * into v_cycle from rush.rush_cycles where id = v_round.cycle_id;
  end if;
  select t.readiness_check into v_check
  from rush.state_transitions t
  where t.machine = p_machine and t.from_state = v_from and t.to_state = p_to;
  if v_check is null then
    return v_out;
  end if;

  if v_check = 'cycle_open' then
    if v_cycle.opens_at is null or v_cycle.closes_at is null then
      v_out := v_out || jsonb_build_object('code', 'WINDOW_MISSING', 'severity', 'blocker', 'overridable', false,
        'message', 'Set when applications open and close.', 'fix', 'settings.window', 'fixId', null, 'count', null);
    elsif v_cycle.closes_at <= now() then
      v_out := v_out || jsonb_build_object('code', 'WINDOW_ENDED', 'severity', 'blocker', 'overridable', false,
        'message', 'The application window has already ended.', 'fix', 'settings.window', 'fixId', null, 'count', null);
    end if;
    select count(*) into v_count from rush.application_questions q where q.cycle_id = v_cycle.id;
    if v_count = 0 then
      v_out := v_out || jsonb_build_object('code', 'NO_QUESTIONS', 'severity', 'blocker', 'overridable', false,
        'message', 'The application has no questions.', 'fix', 'settings.questions', 'fixId', null, 'count', 0);
    end if;
    select count(*) into v_count from rush.rounds r where r.cycle_id = v_cycle.id;
    if v_count = 0 then
      v_out := v_out || jsonb_build_object('code', 'NO_ROUNDS', 'severity', 'blocker', 'overridable', false,
        'message', 'The cycle has no rounds.', 'fix', 'rounds', 'fixId', null, 'count', 0);
    end if;
    -- Screening gets its rubric when its first batch is created.
    select count(*) into v_count from rush.rounds r
    where r.cycle_id = v_cycle.id and r.kind <> 'APPLICATION_SCREEN'
      and not exists (select 1 from rush.rubrics b join rush.rubric_criteria k on k.rubric_id = b.id where b.round_id = r.id);
    if v_count > 0 then
      v_out := v_out || jsonb_build_object('code', 'ROUND_WITHOUT_RUBRIC', 'severity', 'blocker', 'overridable', false,
        'message', format('%s %s no rubric with criteria.', v_count, case when v_count = 1 then 'round has' else 'rounds have' end),
        'fix', 'rounds', 'fixId', null, 'count', v_count);
    end if;
    if not exists (
      select 1 from rush.memberships m join rush.profiles p on p.id = m.user_id
      where m.cycle_id = v_cycle.id and m.role = 'OWNER' and m.active and p.active
    ) then
      v_out := v_out || jsonb_build_object('code', 'NO_OWNER', 'severity', 'blocker', 'overridable', false,
        'message', 'The cycle has no active Owner.', 'fix', 'people', 'fixId', null, 'count', 0);
    end if;
    select count(*) into v_count from rush.memberships m join rush.profiles p on p.id = m.user_id
    where m.cycle_id = v_cycle.id and m.role = 'MEMBER' and m.active and p.active;
    if v_count < 2 then
      v_out := v_out || jsonb_build_object('code', 'FEW_EVALUATORS', 'severity', 'warning', 'overridable', false,
        'message', format('Only %s active %s to evaluate. Rounds need two independent evaluators per applicant.', v_count, case when v_count = 1 then 'member' else 'members' end),
        'fix', 'people', 'fixId', null, 'count', v_count);
    end if;

  elsif v_check = 'cycle_rounds_closed' then
    select count(*) into v_count from rush.rounds r
    where r.cycle_id = v_cycle.id and r.status not in ('FROZEN', 'FINALIZED', 'ARCHIVED');
    if v_count > 0 then
      v_out := v_out || jsonb_build_object('code', 'ROUNDS_OPEN', 'severity', 'blocker', 'overridable', false,
        'message', format('%s %s still open. Close grading on every round first.', v_count, case when v_count = 1 then 'round is' else 'rounds are' end),
        'fix', 'rounds', 'fixId', null, 'count', v_count);
    end if;

  elsif v_check = 'export_since_close' then
    if rush.cycle_export_since_close(v_cycle.id) is null then
      v_out := v_out || jsonb_build_object('code', 'EXPORT_REQUIRED', 'severity', 'blocker', 'overridable', false,
        'message', 'Export the cycle records after it closed. The projects-only CSV does not count.',
        'fix', 'records.export', 'fixId', null, 'count', null);
    end if;

  elsif v_check = 'round_open' then
    if v_cycle.status not in ('OPEN', 'IN_PROCESS') then
      v_out := v_out || jsonb_build_object('code', 'CYCLE_STATE', 'severity', 'blocker', 'overridable', false,
        'message', 'The cycle must be open or in process before a round can open.', 'fix', 'settings.status', 'fixId', null, 'count', null);
    end if;

  elsif v_check = 'round_close' then
    if v_cycle.status not in ('OPEN', 'IN_PROCESS', 'DECISION_LOCK') then
      v_out := v_out || jsonb_build_object('code', 'CYCLE_STATE', 'severity', 'blocker', 'overridable', false,
        'message', 'The cycle is not in a state where grading can close.', 'fix', 'settings.status', 'fixId', null, 'count', null);
    end if;
    -- Screening has its own three-review batch and freeze contract; its coverage
    -- is not an interview-coverage question (round_close_summary refuses it).
    if v_round.kind <> 'APPLICATION_SCREEN' then
      v_summary := rush.round_close_summary(p_id);
      if (v_summary->>'applicants')::integer = 0 then
        v_out := v_out || jsonb_build_object('code', 'NO_APPLICANTS', 'severity', 'blocker', 'overridable', true,
          'message', 'No applicants are enrolled or assigned to this round.', 'fix', 'round.coverage', 'fixId', p_id, 'count', 0);
      end if;
      if (v_summary->>'applicantsIncomplete')::integer > 0 then
        v_count := (v_summary->>'applicantsIncomplete')::integer;
        v_out := v_out || jsonb_build_object('code', 'INCOMPLETE_COVERAGE', 'severity', 'blocker', 'overridable', true,
          'message', format('%s %s still need two valid independent evaluations.', v_count, case when v_count = 1 then 'applicant' else 'applicants' end),
          'fix', 'round.coverage', 'fixId', p_id, 'count', v_count);
      end if;
      if (v_summary->>'openAssignments')::integer > 0 then
        v_count := (v_summary->>'openAssignments')::integer;
        v_out := v_out || jsonb_build_object('code', 'OPEN_ASSIGNMENTS', 'severity', 'blocker', 'overridable', true,
          'message', format('%s %s unfinished. Closing locks them.', v_count, case when v_count = 1 then 'assignment is' else 'assignments are' end),
          'fix', 'round.coverage', 'fixId', p_id, 'count', v_count);
      end if;
    end if;
  end if;
  return v_out;
end;
$$;

-- --------------------------------------------------------- readiness reports

create function rush.cycle_readiness(p_cycle_id text, p_to text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cycle text := rush.authz_require('MANAGE_CYCLE', 'cycle', p_cycle_id);
  v_from text;
  v_to text := p_to;
  v_blockers jsonb;
begin
  select c.status::text into v_from from rush.rush_cycles c where c.id = v_cycle;
  if v_to is null then
    select t.to_state into v_to from rush.state_transitions t where t.machine = 'cycle' and t.from_state = v_from limit 1;
  end if;
  if v_to is null or not exists (select 1 from rush.state_transitions t where t.machine = 'cycle' and t.from_state = v_from and t.to_state = v_to) then
    return jsonb_build_object('cycleId', v_cycle, 'from', v_from, 'to', v_to, 'legal', false, 'ready', false,
      'canOverride', false, 'blockers', '[]'::jsonb);
  end if;
  v_blockers := rush.transition_blockers('cycle', v_cycle, v_to);
  return jsonb_build_object('cycleId', v_cycle, 'from', v_from, 'to', v_to, 'legal', true,
    'ready', not exists (select 1 from jsonb_array_elements(v_blockers) b where b->>'severity' = 'blocker'),
    'canOverride', rush.transition_override_allowed(v_cycle)
      and not exists (select 1 from jsonb_array_elements(v_blockers) b where b->>'severity' = 'blocker' and (b->>'overridable')::boolean is not true),
    'capability', (select t.capability from rush.state_transitions t where t.machine = 'cycle' and t.from_state = v_from and t.to_state = v_to),
    'blockers', v_blockers);
end;
$$;

create function rush.round_readiness(p_round_id text, p_to text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cycle text := rush.authz_require('MANAGE_CYCLE', 'round', p_round_id);
  v_from text;
  v_to text := p_to;
  v_blockers jsonb;
begin
  select r.status::text into v_from from rush.rounds r where r.id = p_round_id;
  if v_to is null then
    select t.to_state into v_to from rush.state_transitions t where t.machine = 'round' and t.from_state = v_from limit 1;
  end if;
  if v_to is null or not exists (select 1 from rush.state_transitions t where t.machine = 'round' and t.from_state = v_from and t.to_state = v_to) then
    return jsonb_build_object('roundId', p_round_id, 'cycleId', v_cycle, 'from', v_from, 'to', v_to, 'legal', false,
      'ready', false, 'canOverride', false, 'blockers', '[]'::jsonb);
  end if;
  v_blockers := rush.transition_blockers('round', p_round_id, v_to);
  return jsonb_build_object('roundId', p_round_id, 'cycleId', v_cycle, 'from', v_from, 'to', v_to, 'legal', true,
    'ready', not exists (select 1 from jsonb_array_elements(v_blockers) b where b->>'severity' = 'blocker'),
    'canOverride', rush.transition_override_allowed(v_cycle)
      and not exists (select 1 from jsonb_array_elements(v_blockers) b where b->>'severity' = 'blocker' and (b->>'overridable')::boolean is not true),
    'blockers', v_blockers);
end;
$$;

-- ------------------------------------------------------------------ writers

-- Shared by both writers: given the blocker list, either returns the codes that
-- were overridden (empty array when none) or raises. p_machine only shapes the
-- message.
create function rush.transition_enforce(p_blockers jsonb, p_override_reason text, p_cycle text, p_what text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_blocking jsonb := coalesce((select jsonb_agg(b) from jsonb_array_elements(p_blockers) b where b->>'severity' = 'blocker'), '[]'::jsonb);
  v_hard integer := (select count(*) from jsonb_array_elements(v_blocking) b where (b->>'overridable')::boolean is not true);
  v_reason text := nullif(btrim(coalesce(p_override_reason, '')), '');
begin
  if jsonb_array_length(v_blocking) = 0 then
    return '[]'::jsonb;
  end if;
  if v_hard > 0 then
    raise exception 'Cannot %: resolve the blockers first.', p_what using errcode = 'P0001',
      detail = jsonb_build_object('blockers', p_blockers, 'canOverride', false)::text;
  end if;
  if v_reason is null then
    raise exception 'Cannot %: resolve the blockers, or continue anyway with a reason.', p_what using errcode = 'P0001',
      detail = jsonb_build_object('blockers', p_blockers, 'canOverride', rush.transition_override_allowed(p_cycle))::text;
  end if;
  if not rush.transition_override_allowed(p_cycle) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_reason) not between 10 and 500 then
    raise exception 'Give a reason of 10 to 500 characters.' using errcode = '22023';
  end if;
  return (select jsonb_agg(b->'code') from jsonb_array_elements(v_blocking) b);
end;
$$;

create function rush.transition_cycle(
  p_command_id uuid,
  p_cycle_id text,
  p_to text,
  p_expected_status text,
  p_override_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb;
  v_cycle text;
  v_from text;
  v_to rush.cycle_status;
  v_tr rush.state_transitions%rowtype;
  v_overridden jsonb;
  v_result jsonb;
  v_reason text := nullif(btrim(coalesce(p_override_reason, '')), '');
begin
  v_replay := rush.kernel_begin(p_command_id, 'cycle.transition', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_to, p_expected_status, p_override_reason)));
  if v_replay is not null then
    return v_replay;
  end if;
  -- The cycle comes from the resource row; the minimum capability for the machine
  -- is checked before legality so an outsider learns nothing about state.
  v_cycle := rush.authz_require('MANAGE_CYCLE', 'cycle', p_cycle_id);
  if p_expected_status is null or p_to is null then
    raise exception 'expected status and target status are required' using errcode = '22023';
  end if;
  begin
    v_to := p_to::rush.cycle_status;
    perform p_expected_status::rush.cycle_status;
  exception when invalid_text_representation then
    raise exception 'unknown cycle status' using errcode = '22023';
  end;
  select c.status::text into v_from from rush.rush_cycles c where c.id = v_cycle for update;
  if v_from is distinct from p_expected_status then
    raise exception 'cycle status changed' using errcode = '40001',
      detail = jsonb_build_object('id', v_cycle, 'status', v_from, 'expectedStatus', p_expected_status)::text;
  end if;
  if v_from = p_to then
    v_result := jsonb_build_object('id', v_cycle, 'from', v_from, 'to', p_to, 'status', v_from, 'changed', false, 'override', false);
    perform rush.kernel_finish(p_command_id, v_result);
    return v_result;
  end if;
  select * into v_tr from rush.state_transitions t where t.machine = 'cycle' and t.from_state = v_from and t.to_state = p_to;
  if not found then
    raise exception 'Cannot move a cycle from % to %.', v_from, p_to using errcode = 'P0001',
      detail = jsonb_build_object('blockers', jsonb_build_array(jsonb_build_object('code', 'ILLEGAL_TRANSITION',
        'severity', 'blocker', 'overridable', false, 'message', format('A cycle cannot move from %s to %s.', v_from, p_to),
        'fix', null, 'fixId', null, 'count', null)))::text;
  end if;
  if v_tr.capability <> 'MANAGE_CYCLE' then
    perform rush.authz_require(v_tr.capability, 'cycle', v_cycle);
  end if;

  v_overridden := rush.transition_enforce(rush.transition_blockers('cycle', v_cycle, p_to), p_override_reason, v_cycle,
    format('move the cycle to %s', p_to));

  update rush.rush_cycles set status = v_to where id = v_cycle;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), v_cycle, 'CYCLE_STATUS_CHANGED', 'RushCycle', v_cycle,
    jsonb_build_object('from', v_from, 'to', p_to, 'via', 'transition_cycle')
      || case when jsonb_array_length(v_overridden) > 0
              then jsonb_build_object('override', true, 'overriddenBlockers', v_overridden, 'overrideReason', v_reason)
              else '{}'::jsonb end);
  perform rush.kernel_emit(p_command_id, 'cycle.transition', 'cycle', v_cycle,
    case when jsonb_array_length(v_overridden) > 0 then 'cycle.transition_overridden' else 'cycle.transitioned' end,
    -- The free-text reason is NOT stored here: event_log is immutable and has no
    -- retention. It lives in the audit_events row above.
    jsonb_build_object('from', v_from, 'to', p_to)
      || case when jsonb_array_length(v_overridden) > 0 then jsonb_build_object('override', true, 'overriddenBlockers', v_overridden) else '{}'::jsonb end,
    v_cycle);
  v_result := jsonb_build_object('id', v_cycle, 'from', v_from, 'to', p_to, 'status', p_to, 'changed', true,
    'override', jsonb_array_length(v_overridden) > 0);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

create function rush.transition_round(
  p_command_id uuid,
  p_round_id text,
  p_to text,
  p_expected_status text,
  p_override_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb;
  v_cycle text;
  v_from text;
  v_to rush.round_status;
  v_tr rush.state_transitions%rowtype;
  v_overridden jsonb;
  v_result jsonb;
  v_reason text := nullif(btrim(coalesce(p_override_reason, '')), '');
begin
  v_replay := rush.kernel_begin(p_command_id, 'round.transition', rush.kernel_input_hash(jsonb_build_array(p_round_id, p_to, p_expected_status, p_override_reason)));
  if v_replay is not null then
    return v_replay;
  end if;
  v_cycle := rush.authz_require('MANAGE_CYCLE', 'round', p_round_id);
  if p_expected_status is null or p_to is null then
    raise exception 'expected status and target status are required' using errcode = '22023';
  end if;
  begin
    v_to := p_to::rush.round_status;
    perform p_expected_status::rush.round_status;
  exception when invalid_text_representation then
    raise exception 'unknown round status' using errcode = '22023';
  end;
  -- Hold the cycle row so its status cannot move under the check below.
  perform 1 from rush.rush_cycles c where c.id = v_cycle for share;
  select r.status::text into v_from from rush.rounds r where r.id = p_round_id for update;
  if v_from is distinct from p_expected_status then
    raise exception 'round status changed' using errcode = '40001',
      detail = jsonb_build_object('id', p_round_id, 'cycleId', v_cycle, 'status', v_from, 'expectedStatus', p_expected_status)::text;
  end if;
  if v_from = p_to then
    v_result := jsonb_build_object('id', p_round_id, 'from', v_from, 'to', p_to, 'status', v_from, 'changed', false, 'override', false);
    perform rush.kernel_finish(p_command_id, v_result);
    return v_result;
  end if;
  select * into v_tr from rush.state_transitions t where t.machine = 'round' and t.from_state = v_from and t.to_state = p_to;
  if not found then
    raise exception 'Cannot move a round from % to %.', v_from, p_to using errcode = 'P0001',
      detail = jsonb_build_object('blockers', jsonb_build_array(jsonb_build_object('code', 'ILLEGAL_TRANSITION',
        'severity', 'blocker', 'overridable', false, 'message', format('A round cannot move from %s to %s.', v_from, p_to),
        'fix', null, 'fixId', null, 'count', null)))::text;
  end if;
  if v_tr.capability <> 'MANAGE_CYCLE' then
    perform rush.authz_require(v_tr.capability, 'round', p_round_id);
  end if;

  v_overridden := rush.transition_enforce(rush.transition_blockers('round', p_round_id, p_to), p_override_reason, v_cycle,
    format('move the round to %s', p_to));

  update rush.rounds set status = v_to where id = p_round_id;
  -- Closing grading locks submitted work (unchanged from set_round_status).
  if p_to = 'FROZEN' then
    update rush.evaluations e set status = 'LOCKED'
    from rush.evaluation_assignments a
    where e.assignment_id = a.id and a.round_id = p_round_id and e.status = 'SUBMITTED';
    update rush.evaluation_assignments set status = 'LOCKED' where round_id = p_round_id and status = 'SUBMITTED';
  end if;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), v_cycle, 'ROUND_STATUS_CHANGED', 'Round', p_round_id,
    jsonb_build_object('from', v_from, 'to', p_to, 'via', 'transition_round')
      || case when jsonb_array_length(v_overridden) > 0
              then jsonb_build_object('override', true, 'overriddenBlockers', v_overridden, 'overrideReason', v_reason)
              else '{}'::jsonb end);
  perform rush.kernel_emit(p_command_id, 'round.transition', 'round', p_round_id,
    case when jsonb_array_length(v_overridden) > 0 then 'round.transition_overridden' else 'round.transitioned' end,
    -- The free-text reason is NOT stored here: event_log is immutable and has no
    -- retention. It lives in the audit_events row above.
    jsonb_build_object('from', v_from, 'to', p_to)
      || case when jsonb_array_length(v_overridden) > 0 then jsonb_build_object('override', true, 'overriddenBlockers', v_overridden) else '{}'::jsonb end,
    v_cycle);
  v_result := jsonb_build_object('id', p_round_id, 'from', v_from, 'to', p_to, 'status', p_to, 'changed', true,
    'override', jsonb_array_length(v_overridden) > 0);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- ----------------------------------------------------------- legacy wrappers
-- Same signatures and Board/Owner gate as before; the work is the writers'. The
-- wrapper takes the row lock so the expected status it passes is the live one.
-- Behavior changes versus the old bodies are listed in docs/features/state-transitions.md:
-- readiness is enforced (no override path here: use the command), illegal moves
-- raise P0001 instead of 55000, and archive needs an Owner plus an export.

create or replace function rush.set_round_status(target_round_id text, next_status rush.round_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_row rush.rounds%rowtype;
begin
  select * into current_row from rush.rounds where id = target_round_id for update;
  if current_row.id is null or not rush.has_cycle_role(current_row.cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform rush.transition_round(gen_random_uuid(), target_round_id, next_status::text, current_row.status::text, null);
end;
$$;

create or replace function rush.set_cycle_status(target_cycle_id text, next_status rush.cycle_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status rush.cycle_status;
begin
  if not rush.has_cycle_role(target_cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select status into current_status from rush.rush_cycles where id = target_cycle_id for update;
  if current_status is null then
    raise exception 'cycle missing' using errcode = 'P0002';
  end if;
  perform rush.transition_cycle(gen_random_uuid(), target_cycle_id, next_status::text, current_status::text, null);
end;
$$;

create or replace function rush.archive_cycle_records(c text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_status text;
  result jsonb;
begin
  if not rush.has_cycle_role(c, array['OWNER']::rush.member_role[]) then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  select status::text into current_status from rush.rush_cycles where id = c for update;
  if current_status is null then
    raise exception 'Cycle not found' using errcode = 'P0002';
  end if;
  if current_status = 'ARCHIVED' then
    return jsonb_build_object('status', 'ARCHIVED', 'changed', false);
  end if;
  result := rush.transition_cycle(gen_random_uuid(), c, 'ARCHIVED', current_status, null);
  return jsonb_build_object('status', 'ARCHIVED', 'changed', (result->>'changed')::boolean);
end;
$$;

-- ------------------------------------------------- screening: internal writer
-- The only way, besides transition_round, to change rounds.status. Internal: no API
-- role may call it (the screening functions are security definer and do). It does
-- not authorize; the caller has already checked SCREENING_ADMINISTRATION on the
-- round's cycle. Returns true when the status moved, false for a no-op (already
-- there). A move not in the 'screening_round' machine raises 55000.
create function rush.transition_round_internal(p_round_id text, p_to text, p_reason_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round rush.rounds%rowtype;
  v_to rush.round_status;
begin
  if p_reason_code is null or p_reason_code !~ '^[A-Z][A-Z_]{1,59}$' then
    raise exception 'reason code required' using errcode = '22023';
  end if;
  v_to := p_to::rush.round_status;
  select * into v_round from rush.rounds where id = p_round_id for update;
  if v_round.id is null then
    raise exception 'round missing' using errcode = 'P0002';
  end if;
  if v_round.status = v_to then
    return false;
  end if;
  if v_round.kind <> 'APPLICATION_SCREEN' then
    raise exception 'internal round moves are for screening rounds only' using errcode = '55000';
  end if;
  if not exists (select 1 from rush.state_transitions t
                 where t.machine = 'screening_round' and t.from_state = v_round.status::text and t.to_state = p_to) then
    raise exception 'Cannot move a screening round from % to %.', v_round.status, p_to using errcode = '55000';
  end if;
  update rush.rounds set status = v_to, updated_at = now() where id = p_round_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), v_round.cycle_id, 'ROUND_STATUS_CHANGED', 'Round', p_round_id,
    jsonb_build_object('from', v_round.status, 'to', p_to, 'via', 'transition_round_internal', 'reason', p_reason_code));
  perform rush.kernel_emit(null, null, 'round', p_round_id, 'round.transitioned',
    jsonb_build_object('from', v_round.status, 'to', p_to, 'via', 'screening', 'reason', p_reason_code), v_round.cycle_id);
  return true;
end;
$$;

-- The screening flow, unchanged in behavior: the same checks, writes and audit rows
-- as before. The only difference is that the round's status now moves through
-- transition_round_internal instead of a direct UPDATE. reset_screening_batch
-- previously set EVERY screening round of the cycle to PUBLISHED, whatever it was;
-- it now moves only those with a legal move to PUBLISHED, so a FINALIZED or
-- ARCHIVED round is left alone instead of being reopened.
create or replace function rush.freeze_screening_batch(target_batch_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=rush.actor_id(); target_cycle text; required_count integer; v_round text;
begin
  select cycle_id,reviews_per_application into target_cycle,required_count from rush.screening_batches where id=target_batch_id and status='PUBLISHED' for update;
  if target_cycle is null or not rush.has_cycle_capability(target_cycle,'SCREENING_ADMINISTRATION') then raise exception 'forbidden' using errcode='42501'; end if;
  if exists(select 1 from rush.screening_assignments a join rush.screening_packets p on p.id=a.packet_id where p.batch_id=target_batch_id and a.status not in ('SUBMITTED','RECUSED')) or exists(select 1 from rush.screening_packets p where p.batch_id=target_batch_id and (select count(*) from rush.screening_assignments a where a.packet_id=p.id and a.status='SUBMITTED')<>required_count) then raise exception 'three submitted reviews are required for every packet' using errcode='55000'; end if;
  update rush.screening_assignments set status='LOCKED',updated_at=now() where packet_id in(select id from rush.screening_packets where batch_id=target_batch_id) and status='SUBMITTED';
  update rush.screening_batches set status='FROZEN',frozen_at=now() where id=target_batch_id;
  select r.round_id into v_round from rush.rubrics r join rush.screening_batches b on b.rubric_id=r.id where b.id=target_batch_id;
  if v_round is not null then perform rush.transition_round_internal(v_round, 'FROZEN', 'SCREENING_FROZEN'); end if;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(actor,target_cycle,'SCREENING_FROZEN','ScreeningBatch',target_batch_id);
end $$;

create or replace function rush.commit_screening_assignments(target_batch_id text, proposal jsonb, commitment text, summary jsonb) returns integer
language plpgsql security definer set search_path = '' as $_$
declare actor uuid:=rush.actor_id(); target_cycle text; required_count integer; inserted_count integer; v_round text;
begin
  select cycle_id,reviews_per_application into target_cycle,required_count from rush.screening_batches where id=target_batch_id and status='DRAFT' for update;
  if target_cycle is null or not rush.has_cycle_capability(target_cycle,'SCREENING_ADMINISTRATION') then raise exception 'forbidden' using errcode='42501'; end if;
  if jsonb_typeof(proposal)<>'array' or char_length(commitment)<>64 then raise exception 'invalid proposal' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(proposal) x where jsonb_typeof(x)<>'object' or jsonb_typeof(x->'packetId')<>'string' or jsonb_typeof(x->'reviewerId')<>'string' or (x->>'packetId') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$' or (x->>'reviewerId') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$') then raise exception 'invalid assignment identifiers' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(proposal) x group by x->>'packetId',x->>'reviewerId' having count(*)>1) then raise exception 'duplicate assignment proposal' using errcode='22023'; end if;
  if exists(select 1 from rush.screening_packets where batch_id=target_batch_id and redaction_status<>'APPROVED') then raise exception 'every packet requires approval' using errcode='55000'; end if;
  if exists(select 1 from jsonb_array_elements(proposal) x where not exists(select 1 from rush.screening_packets p where p.id=x->>'packetId' and p.batch_id=target_batch_id and p.redaction_status='APPROVED') or not exists(select 1 from rush.screening_reviewers r where r.batch_id=target_batch_id and r.reviewer_id=(x->>'reviewerId')::uuid and r.active) or not rush.is_eligible_screening_reviewer(target_cycle,(x->>'reviewerId')::uuid) or exists(select 1 from rush.screening_packets p join rush.conflict_declarations c on c.application_id=p.application_id where p.id=x->>'packetId' and c.declarer_id=(x->>'reviewerId')::uuid)) then raise exception 'proposal contains an ineligible assignment' using errcode='42501'; end if;
  if exists(select 1 from rush.screening_packets p where p.batch_id=target_batch_id and (select count(*) from jsonb_array_elements(proposal) x where x->>'packetId'=p.id)<>required_count) then raise exception 'every packet needs distinct reviewers' using errcode='22023'; end if;
  if exists(select 1 from rush.screening_reviewers r where r.batch_id=target_batch_id and (select count(*) from jsonb_array_elements(proposal) x where x->>'reviewerId'=r.reviewer_id::text)>r.capacity) then raise exception 'reviewer capacity exceeded' using errcode='22023'; end if;
  insert into rush.screening_assignments(packet_id,reviewer_id) select x->>'packetId',(x->>'reviewerId')::uuid from jsonb_array_elements(proposal) x;
  get diagnostics inserted_count=row_count;
  update rush.screening_batches set status='PUBLISHED',seed_commitment=commitment,published_at=now() where id=target_batch_id;
  select r.round_id into v_round from rush.rubrics r join rush.screening_batches b on b.rubric_id=r.id where b.id=target_batch_id;
  if v_round is not null then perform rush.transition_round_internal(v_round, 'ACTIVE', 'SCREENING_DISTRIBUTED'); end if;
  update rush.rubrics set frozen_at=now() where id=(select rubric_id from rush.screening_batches where id=target_batch_id);
  insert into rush.screening_distribution_runs(batch_id,seed_commitment,assignment_count,summary,created_by) values(target_batch_id,commitment,inserted_count,summary,actor);
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata) values(actor,target_cycle,'SCREENING_DISTRIBUTED','ScreeningBatch',target_batch_id,jsonb_build_object('assignments',inserted_count));
  return inserted_count;
end $_$;

create or replace function rush.reset_screening_batch(target_batch_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := rush.actor_id();
  target_cycle text;
  batch_status text;
  n_packets integer;
  n_assignments integer;
  v_round record;
begin
  select b.cycle_id, b.status into target_cycle, batch_status
  from rush.screening_batches b
  where b.id = target_batch_id
  for update;
  if actor is null or target_cycle is null or not rush.has_cycle_capability(target_cycle, 'SCREENING_ADMINISTRATION') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if batch_status <> 'DRAFT' and (
    batch_status <> 'PUBLISHED'
    or exists (
      select 1
      from rush.screening_reviews r
      join rush.screening_assignments a on a.id = r.assignment_id
      join rush.screening_packets p on p.id = a.packet_id
      where p.batch_id = target_batch_id
    )
  ) then
    raise exception 'reviews already submitted; the batch cannot be reset' using errcode = '55000';
  end if;

  select count(*) into n_packets from rush.screening_packets where batch_id = target_batch_id;
  select count(*) into n_assignments
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  where p.batch_id = target_batch_id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, target_cycle, 'SCREENING_BATCH_RESET', 'ScreeningBatch', target_batch_id,
    jsonb_build_object('status', batch_status, 'packets', n_packets, 'assignments', n_assignments));

  delete from rush.screening_batches where id = target_batch_id;

  for v_round in
    select r.id from rush.rounds r
    where r.cycle_id = target_cycle and r.kind = 'APPLICATION_SCREEN' and r.status <> 'PUBLISHED'
      and exists (select 1 from rush.state_transitions t
                  where t.machine = 'screening_round' and t.from_state = r.status::text and t.to_state = 'PUBLISHED')
    order by r.id
  loop
    perform rush.transition_round_internal(v_round.id, 'PUBLISHED', 'SCREENING_BATCH_RESET');
  end loop;
  update rush.rubrics set frozen_at = null
  where round_id in (select id from rush.rounds where cycle_id = target_cycle and kind = 'APPLICATION_SCREEN');
end;
$$;

-- -------------------------------------------------------------------- grants

revoke all on function rush.transition_override_allowed(text), rush.transition_blockers(text, text, text),
  rush.transition_enforce(jsonb, text, text, text) from public, anon, authenticated, service_role;
revoke all on function rush.cycle_readiness(text, text), rush.round_readiness(text, text),
  rush.transition_cycle(uuid, text, text, text, text), rush.transition_round(uuid, text, text, text, text) from public, anon;
grant execute on function rush.cycle_readiness(text, text), rush.round_readiness(text, text),
  rush.transition_cycle(uuid, text, text, text, text), rush.transition_round(uuid, text, text, text, text) to authenticated, service_role;
revoke all on function rush.transition_round_internal(text, text, text) from public, anon, authenticated, service_role;
