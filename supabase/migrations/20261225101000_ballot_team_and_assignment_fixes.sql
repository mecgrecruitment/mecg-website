-- Safe to apply before or after the app deploy.
--
-- A vote cast before the voter declared a conflict is kept but no longer
-- counted. Ballots already sealed keep their counts.

CREATE OR REPLACE FUNCTION rush.control_hash_ballot(target_cycle_id text, target_application_id text, expected_stage text, operation text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  required_votes int;
  rule record;
  sealed rush.hash_ballot_seals%rowtype;
  yes_votes int;
  no_votes int;
  unsure_votes int;
  total_cast int;
begin
  if actor is null or not (
    rush.has_cycle_role(target_cycle_id, array['BOARD', 'OWNER']::rush.member_role[])
    or (coalesce(expected_stage = 'FINAL', false) and rush.has_cycle_role(target_cycle_id, array['PANEL']::rush.member_role[]))
  ) then raise exception 'forbidden' using errcode = '42501'; end if;
  if operation is null or operation not in ('OPEN', 'SEAL', 'REVEAL') then
    raise exception 'unknown ballot action' using errcode = '22023';
  end if;

  if operation = 'OPEN' then
    -- Promotion of a pending presenter writes the cycle. Acquire that lock
    -- up front so two simultaneous openings cannot deadlock on an upgrade.
    select c.hash_quorum into required_votes from rush.rush_cycles c where c.id = target_cycle_id for update;
  else
    select c.hash_quorum into required_votes from rush.rush_cycles c where c.id = target_cycle_id for share;
  end if;
  if expected_stage is null or rush.current_hash_stage(target_cycle_id) is distinct from expected_stage then
    raise exception 'the Hash stage changed. Reload the room' using errcode = '55000';
  end if;
  select * into app_row from rush.applications
  where id = target_application_id and cycle_id = target_cycle_id for update;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  if exists (select 1 from rush.conflict_declarations where application_id = app_row.id and declarer_id = actor) then
    raise exception 'conflict declared for this applicant' using errcode = '42501';
  end if;

  select * into sealed from rush.hash_ballot_seals s
  where s.application_id = app_row.id and s.stage = expected_stage;
  if operation = 'OPEN' and sealed.application_id is not null then
    raise exception 'the ballot is already sealed' using errcode = '55000';
  end if;
  if operation = 'REVEAL' and sealed.application_id is null then
    raise exception 'seal the ballot before revealing the result' using errcode = '55000';
  end if;
  if sealed.revealed_at is null then
    select * into rule from rush.hash_stage_rule(expected_stage);
    if not (app_row.status = any(rule.ballot_statuses))
       or app_row.status in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
       or exists (select 1 from rush.decisions d where d.application_id = app_row.id
          and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')) then
      raise exception 'application is not on this ballot' using errcode = '55000';
    end if;
  end if;

  if operation = 'OPEN' then
    insert into rush.hash_ballot_openings values (app_row.id, expected_stage) on conflict do nothing;
    if found then
      insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
      values (actor, target_cycle_id, 'HASH_BALLOT_OPENED', 'Application', app_row.id, jsonb_build_object('stage', expected_stage));
    end if;
    delete from rush.hash_pending_presenters
    where cycle_id = target_cycle_id and application_id = app_row.id;
    if found then
      update rush.rush_cycles set hash_presenting_application_id = app_row.id where id = target_cycle_id;
    end if;
    return 'true'::jsonb;
  end if;

  if sealed.application_id is null then
    if not exists (
      select 1 from rush.hash_ballot_openings o where o.application_id = app_row.id and o.stage = expected_stage
    ) then
      raise exception 'the facilitator has not opened voting for this applicant' using errcode = '55000';
    end if;
    select count(*) filter (where v.vote = 'YES')::int,
           count(*) filter (where v.vote = 'NO')::int,
           count(*) filter (where v.vote = 'UNSURE')::int
    into yes_votes, no_votes, unsure_votes
    from rush.hash_votes v where v.application_id = app_row.id and v.stage = expected_stage
    and not exists (select 1 from rush.conflict_declarations vc
      where vc.application_id = v.application_id and vc.declarer_id = v.voter_id);
    if yes_votes + no_votes + unsure_votes < required_votes then
      raise exception 'not enough votes yet' using errcode = '55000';
    end if;
    insert into rush.hash_ballot_seals (application_id, stage, quorum, yes_count, no_count, unsure_count)
    values (app_row.id, expected_stage, required_votes, yes_votes, no_votes, unsure_votes)
    returning * into sealed;
    insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
    values (actor, target_cycle_id, 'HASH_BALLOT_SEALED', 'Application', app_row.id,
            jsonb_build_object('stage', expected_stage, 'quorum', required_votes));
  end if;

  total_cast := sealed.yes_count + sealed.no_count + sealed.unsure_count;
  if operation = 'SEAL' then
    return jsonb_build_object(
      'applicationId', app_row.id, 'yes', 0, 'no', 0, 'unsure', 0,
      'total', total_cast, 'quorum', sealed.quorum, 'outcome', 'SEALED'
    );
  end if;

  if sealed.revealed_at is null then
    update rush.hash_ballot_seals set revealed_at = now()
    where application_id = app_row.id and stage = expected_stage;
    insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
    values (actor, target_cycle_id, 'HASH_BALLOT_REVEALED', 'Application', app_row.id,
            jsonb_build_object('stage', expected_stage));
  end if;
  return jsonb_build_object(
    'applicationId', app_row.id, 'yes', sealed.yes_count, 'no', sealed.no_count, 'unsure', sealed.unsure_count,
    'total', total_cast, 'quorum', sealed.quorum,
    'outcome', case when rush.hash_passes(sealed.yes_count, total_cast) then 'OFFER' else 'REJECT' end
  );
end;
$function$;

CREATE OR REPLACE FUNCTION rush.hash_tally(target_cycle_id text)
 RETURNS TABLE(application_id text, yes_count integer, no_count integer, unsure_count integer, total_votes integer, quorum integer, outcome text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  cycle_quorum int;
  open_stage text;
  rule record;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  -- Board only. `grant execute ... to authenticated` means any member could
  -- call this straight from a browser console, and a live running count is
  -- exactly what a secret ballot must not expose: seeing an applicant sitting
  -- at 3 yes / 9 no tells you how to vote. Members read the quorum they need
  -- from rush.rush_cycles.hash_quorum instead, which carries no counts.
  if not rush.has_cycle_role(
    target_cycle_id,
    array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]
  ) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  select c.hash_quorum into cycle_quorum from rush.rush_cycles c where c.id = target_cycle_id;
  if cycle_quorum is null then raise exception 'cycle missing' using errcode = 'P0002'; end if;
  -- No open vote is an empty list, not an error: the board's decision page
  -- reads this on every load, including the weeks when nothing is open.
  open_stage := rush.current_hash_stage(target_cycle_id);
  if open_stage is null then return; end if;
  select * into rule from rush.hash_stage_rule(open_stage);

  return query
  select a.id,
    case when s.revealed_at is not null then s.yes_count else 0 end,
    case when s.revealed_at is not null then s.no_count else 0 end,
    case when s.revealed_at is not null then s.unsure_count else 0 end,
    coalesce(s.yes_count + s.no_count + s.unsure_count, count(v.id)::int),
    coalesce(s.quorum, cycle_quorum),
    case
      when s.application_id is null then case when o.application_id is null then 'WAITING' else 'BLIND' end
      when s.revealed_at is null then 'SEALED'
      when rush.hash_passes(s.yes_count, s.yes_count + s.no_count + s.unsure_count) then 'OFFER'
      else 'REJECT'
    end
  from rush.applications a
  left join rush.hash_ballot_seals s on s.application_id = a.id and s.stage = open_stage
  left join rush.hash_ballot_openings o on o.application_id = a.id and o.stage = open_stage
  left join rush.hash_votes v on o.application_id is not null and s.application_id is null and v.application_id = a.id and v.stage = open_stage
    and not exists (select 1 from rush.conflict_declarations vc
      where vc.application_id = v.application_id and vc.declarer_id = v.voter_id)
  where a.cycle_id = target_cycle_id
    and a.status not in ('DRAFT', 'WITHDRAWN')
    and (s.revealed_at is not null or (
      a.status = any(rule.ballot_statuses)
      and a.status not in ('REJECTED', 'OFFERED', 'WAITLISTED')
      and not exists (
        select 1 from rush.decisions d where d.application_id = a.id
        and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
      )
    ))
    and not exists (
      select 1 from rush.conflict_declarations cd
      where cd.application_id = a.id and cd.declarer_id = rush.actor_id()
    )
  group by a.id, o.application_id, s.application_id, s.quorum, s.yes_count, s.no_count, s.unsure_count, s.revealed_at
  order by a.id;
end;
$function$;

CREATE OR REPLACE FUNCTION rush.hash_live_split(target_cycle_id text, target_application_id text, expected_stage text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if rush.can_view_hash_live_split(target_cycle_id) is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Match the BLIND branch of hash_tally for one applicant. Calling the full
  -- room aggregate here would recount every other ballot on each refresh.
  -- STABLE keeps the gates and vote counts on the same statement snapshot.
  if expected_stage is null or rush.current_hash_stage(target_cycle_id) is distinct from expected_stage then
    return null;
  end if;
  if not exists (
    select 1
    from rush.applications a
    join rush.hash_ballot_openings o on o.application_id = a.id and o.stage = expected_stage
    cross join rush.hash_stage_rule(expected_stage) r
    where a.id = target_application_id and a.cycle_id = target_cycle_id
      and a.status = any(r.ballot_statuses)
      and a.status not in ('DRAFT','WITHDRAWN','REJECTED','OFFERED','WAITLISTED')
      and not exists (select 1 from rush.hash_ballot_seals s where s.application_id = a.id and s.stage = o.stage)
      and not exists (
        select 1 from rush.conflict_declarations cd
        where cd.application_id = a.id and cd.declarer_id = rush.actor_id()
      )
      and not exists (
        select 1 from rush.decisions d where d.application_id = a.id
          and d.status in ('PENDING','APPROVED','LOCKED','RELEASED')
      )
  ) then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'cycleId', target_cycle_id, 'applicationId', target_application_id, 'stage', expected_stage,
      'yes', count(*) filter (where v.vote = 'YES'),
      'unsure', count(*) filter (where v.vote = 'UNSURE'),
      'no', count(*) filter (where v.vote = 'NO'), 'total', count(*)
    )
    from rush.hash_votes v
    where v.cycle_id = target_cycle_id and v.application_id = target_application_id and v.stage = expected_stage
    and not exists (select 1 from rush.conflict_declarations vc
      where vc.application_id = v.application_id and vc.declarer_id = v.voter_id)
  );
end;
$function$;

-- Two overlapping calls would both see the same unplaced applicants.

CREATE OR REPLACE FUNCTION rush.form_case_groups(target_cycle_id text, group_size integer DEFAULT 3)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  case_round_id text;
  applicant_ids text[];
  group_ids text[] := '{}';
  new_group_id text;
  existing_count integer;
  unplaced_count integer;
  group_count integer;
  n integer;
begin
  if not rush.has_cycle_capability(target_cycle_id, 'CASE_GROUPS') then raise exception 'forbidden' using errcode = '42501'; end if;
  if group_size is null or group_size < 2 or group_size > 10 then raise exception 'group size must be 2 to 10' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_cycle_id || ':CASE_GROUPS', 0));

  select id into case_round_id from rush.rounds
  where cycle_id = target_cycle_id and kind = 'GROUP_CASE' and status in ('PUBLISHED', 'ACTIVE')
  order by created_at desc limit 1;
  if case_round_id is null then raise exception 'no Group Case round is published' using errcode = '55000'; end if;

  select array_agg(participation.application_id) into applicant_ids
  from rush.round_participations participation
  join rush.applications application on application.id = participation.application_id
  where participation.round_id = case_round_id
    and application.status not in ('DRAFT', 'WITHDRAWN')
    and not exists (
      select 1 from rush.case_group_members member
      join rush.case_groups existing on existing.id = member.group_id
      where existing.cycle_id = target_cycle_id and member.application_id = participation.application_id
    );
  unplaced_count := coalesce(cardinality(applicant_ids), 0);
  if unplaced_count = 0 then return 0; end if;

  select count(*) into existing_count from rush.case_groups where cycle_id = target_cycle_id;
  group_count := ceil(unplaced_count::numeric / group_size);
  for i in 1..group_count loop
    n := existing_count + i;
    insert into rush.case_groups (cycle_id, name, prompt)
    values (target_cycle_id, 'Team ' || case when n <= 26 then chr(64 + n) else n::text end, '')
    returning id into new_group_id;
    group_ids := group_ids || new_group_id;
  end loop;

  insert into rush.case_group_members (group_id, application_id)
  select group_ids[ntile(group_count) over (order by random())], application_id
  from unnest(applicant_ids) as application_id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), target_cycle_id, 'CASE_GROUPS_FORMED', 'RushCycle', target_cycle_id,
    jsonb_build_object('groups', group_count, 'applicants', unplaced_count, 'groupSize', group_size));
  return group_count;
end;
$function$;

-- A saved draft is evidence too: unassigning would delete it, reassigning would
-- strand it.

CREATE OR REPLACE FUNCTION rush.unassign_evaluator(target_assignment_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare assignment_row rush.evaluation_assignments%rowtype; target_cycle text;
begin
  select * into assignment_row from rush.evaluation_assignments where id = target_assignment_id for update;
  if assignment_row.id is null then return false; end if;
  select cycle_id into target_cycle from rush.rounds where id = assignment_row.round_id;
  if not rush.has_cycle_capability(target_cycle, 'APPLICANT_OPERATIONS') then raise exception 'forbidden' using errcode = '42501'; end if;
  if assignment_row.status <> 'ASSIGNED' or exists(select 1 from rush.evaluations where assignment_id = target_assignment_id)
    or exists(select 1 from rush.evaluation_drafts where assignment_id = target_assignment_id)
  then raise exception 'assignment has evidence' using errcode = '55000'; end if;
  delete from rush.evaluation_assignments where id = target_assignment_id;
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
  values(rush.actor_id(), target_cycle, 'EVALUATOR_UNASSIGNED', 'EvaluationAssignment', target_assignment_id,
    jsonb_build_object('evaluatorId', assignment_row.evaluator_id, 'applicationId', assignment_row.application_id, 'roundId', assignment_row.round_id));
  return true;
end $function$;

CREATE OR REPLACE FUNCTION rush.reassign_evaluator(target_assignment_id text, replacement_evaluator_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare assignment_row rush.evaluation_assignments%rowtype; target_cycle text;
begin
  select * into assignment_row from rush.evaluation_assignments where id = target_assignment_id for update;
  if assignment_row.id is null then raise exception 'assignment missing' using errcode = 'P0002'; end if;
  select cycle_id into target_cycle from rush.rounds where id = assignment_row.round_id;
  if not rush.has_cycle_capability(target_cycle, 'APPLICANT_OPERATIONS') then raise exception 'forbidden' using errcode = '42501'; end if;
  if assignment_row.evaluator_id = replacement_evaluator_id then return target_assignment_id; end if;
  if assignment_row.status <> 'ASSIGNED' or exists(select 1 from rush.evaluations where assignment_id = target_assignment_id)
    or exists(select 1 from rush.evaluation_drafts where assignment_id = target_assignment_id)
  then raise exception 'assignment has evidence' using errcode = '55000'; end if;
  if not exists(select 1 from rush.memberships where cycle_id = target_cycle and user_id = replacement_evaluator_id and active)
    or exists(select 1 from rush.conflict_declarations where application_id = assignment_row.application_id and declarer_id = replacement_evaluator_id)
  then raise exception 'replacement evaluator ineligible' using errcode = '42501'; end if;
  if rush.is_enrolled_screening_reviewer(target_cycle, replacement_evaluator_id)
  then raise exception 'replacement evaluator ineligible' using errcode = '42501'; end if;
  update rush.evaluation_assignments set evaluator_id = replacement_evaluator_id, updated_at = now() where id = target_assignment_id;
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
  values(rush.actor_id(), target_cycle, 'EVALUATOR_REASSIGNED', 'EvaluationAssignment', target_assignment_id,
    jsonb_build_object('fromEvaluatorId', assignment_row.evaluator_id, 'toEvaluatorId', replacement_evaluator_id));
  return target_assignment_id;
end $function$;
