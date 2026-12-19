alter table rush.state_transitions
  drop constraint state_transitions_machine_check,
  add constraint state_transitions_machine_check
    check (machine in ('cycle', 'round', 'screening_round', 'application')),
  drop constraint state_transitions_readiness_check_check,
  add constraint state_transitions_readiness_check_check
    check (readiness_check in ('cycle_open', 'cycle_rounds_closed', 'round_open', 'round_close',
      'speed_dating_enrolled', 'group_case_setup'));

-- Manual roster moves. Dedicated workflows such as intake, bulk advancement,
-- decision release, and withdrawal have their own entry points.
insert into rush.state_transitions (machine, from_state, to_state, capability, readiness_check) values
  ('application', 'DRAFT',      'SUBMITTED',    'RECRUITMENT_OPERATIONS', null),
  ('application', 'SUBMITTED',  'NEEDS_INFO',   'RECRUITMENT_OPERATIONS', null),
  ('application', 'SUBMITTED',  'ELIGIBLE',     'RECRUITMENT_OPERATIONS', null),
  ('application', 'NEEDS_INFO', 'SUBMITTED',    'RECRUITMENT_OPERATIONS', null),
  ('application', 'NEEDS_INFO', 'ELIGIBLE',     'RECRUITMENT_OPERATIONS', null),
  ('application', 'ELIGIBLE',   'INVITED',      'RECRUITMENT_OPERATIONS', 'speed_dating_enrolled'),
  ('application', 'INVITED',    'GROUP_CASE',   'RECRUITMENT_OPERATIONS', 'group_case_setup'),
  ('application', 'GROUP_CASE', 'IN_PROCESS',   'RECRUITMENT_OPERATIONS', null),
  ('application', 'IN_PROCESS', 'FINAL_REVIEW', 'RECRUITMENT_OPERATIONS', null);

-- Keep the RPC signature and its error contract for existing app builds.
create or replace function rush.set_application_status(target_application_id text, next_status rush.application_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_row rush.applications%rowtype;
  move_rule rush.state_transitions%rowtype;
  case_round_id text;
  case_rubric_id text;
begin
  select a.* into app_row from rush.applications a where a.id = target_application_id for update;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  if not rush.authz_has('RECRUITMENT_OPERATIONS', app_row.cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (
    select 1 from rush.conflict_declarations c
    where c.application_id = app_row.id and c.declarer_id = rush.actor_id()
  ) then raise exception 'conflict recusal' using errcode = '42501'; end if;
  if next_status in ('OFFERED', 'WAITLISTED', 'REJECTED', 'WITHDRAWN') then
    raise exception 'decision and withdrawal outcomes cannot be set manually' using errcode = '55000';
  end if;

  if next_status <> app_row.status then
    select t.* into move_rule from rush.state_transitions t
    where t.machine = 'application' and t.from_state = app_row.status::text and t.to_state = next_status::text;
    if not found then raise exception 'invalid application transition' using errcode = '55000'; end if;
    if not rush.authz_has(move_rule.capability, app_row.cycle_id) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;

  -- Repeat writes to INVITED also require the applicant's Speed Dating enrollment.
  if (move_rule.readiness_check = 'speed_dating_enrolled'
      or (next_status = app_row.status and next_status = 'INVITED')) and not exists (
    select 1 from rush.round_participations rp
    where rp.application_id = app_row.id
      and rp.round_id = (select id from rush.rounds where cycle_id = app_row.cycle_id and kind = 'SPEED_DATING')
  ) then
    raise exception 'move to Speed Dating through advancement so the applicant is enrolled and staffed' using errcode = '55000';
  end if;

  update rush.applications set status = next_status where id = target_application_id;
  if move_rule.readiness_check = 'group_case_setup' then
    select id into case_round_id from rush.rounds
    where cycle_id = app_row.cycle_id and kind = 'GROUP_CASE' order by created_at desc limit 1;
    select id into case_rubric_id from rush.rubrics where round_id = case_round_id order by version desc limit 1;
    if case_round_id is null or case_rubric_id is null then
      raise exception 'Group Case round or rubric missing' using errcode = '55000';
    end if;
    insert into rush.round_participations
      (round_id, application_id, rubric_id, required_evaluators, assignment_policy, advanced_by)
    values (case_round_id, app_row.id, case_rubric_id, 2, '{"version":1,"strategy":"self_service"}', rush.actor_id())
    on conflict (round_id, application_id) do nothing;
  end if;
  if next_status <> app_row.status then
    insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
    values (rush.actor_id(), app_row.cycle_id, 'APPLICATION_STATUS_CHANGED', 'Application', target_application_id,
      jsonb_build_object('from', app_row.status, 'to', next_status));
  end if;
end;
$$;
