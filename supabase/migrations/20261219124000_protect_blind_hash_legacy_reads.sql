-- Preserve authorized workflow reads while withholding drafts and free text from blind reviewers.

drop policy applications_read_internal on rush.applications;
CREATE POLICY "applications_read_internal" ON "rush"."applications"
  FOR SELECT
  TO "authenticated"
  USING
    (((NOT COALESCE((id IN ( SELECT rush.actor_conflicted_application_ids() AS actor_conflicted_application_ids)), false)) AND ((cycle_id IN ( SELECT
    rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)) OR
    (status <> 'DRAFT'::rush.application_status AND cycle_id IN (SELECT rush.actor_cycles_with_role(ARRAY['PANEL'::rush.member_role]))) OR
    ((cycle_id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) AND (NOT COALESCE((cycle_id IN ( SELECT
    rush.actor_active_screening_reviewer_cycles() AS actor_active_screening_reviewer_cycles)),
    false))) OR
    ((id IN ( SELECT rush.actor_assigned_application_ids() AS actor_assigned_application_ids)) AND (NOT COALESCE((cycle_id IN ( SELECT rush.actor_active_screening_reviewer_cycles()
    AS actor_active_screening_reviewer_cycles)), false))))));

drop policy checkins_read_cycle_staff on rush.checkins;
CREATE POLICY "checkins_read_cycle_staff" ON "rush"."checkins"
  FOR SELECT
  TO "authenticated"
  USING
    ((rush.event_cycle_id(event_id) IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role,
    'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role)));

drop policy event_impressions_read_own_or_staff on rush.event_impressions;
CREATE POLICY "event_impressions_read_own_or_staff" ON "rush"."event_impressions"
  FOR SELECT
  TO "authenticated"
  USING
    (((member_id = ( SELECT rush.actor_id() AS actor_id)) OR (rush.event_cycle_id(event_id) IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role,
    'OWNER'::rush.member_role, 'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role))));

CREATE OR REPLACE VIEW "rush"."evaluations" WITH (security_barrier=true) AS  SELECT source_id AS id,
    assignment_id,
    reviewer_id AS evaluator_id,
    rubric_id,
    version,
    status,
    CASE WHEN pg_has_role(current_user, 'service_role', 'USAGE') OR reviewer_id = (SELECT rush.actor_id()) OR EXISTS (
      SELECT 1 FROM rush.evaluation_assignments assignment JOIN rush.rounds round ON round.id = assignment.round_id
      WHERE assignment.id = assessments.assignment_id AND rush.has_cycle_capability(round.cycle_id, 'CANDIDATE_ACCESS')
    ) THEN evidence END AS evidence,
    submitted_at,
    supersedes_id,
    voided_at,
    created_at,
    updated_at,
    session
   FROM rush.assessments
  WHERE ((source = 'evaluation'::text) AND rush.can_read_compatibility_evaluation(assignment_id, reviewer_id, status));

CREATE OR REPLACE VIEW "rush"."criterion_ratings" WITH (security_barrier=true) AS  SELECT r.id,
    a.source_id AS evaluation_id,
    r."criterionId" AS criterion_id,
    r.score,
    CASE WHEN pg_has_role(current_user, 'service_role', 'USAGE') OR a.reviewer_id = (SELECT rush.actor_id()) OR EXISTS (
      SELECT 1 FROM rush.evaluation_assignments assignment JOIN rush.rounds round ON round.id = assignment.round_id
      WHERE assignment.id = a.assignment_id AND rush.has_cycle_capability(round.cycle_id, 'CANDIDATE_ACCESS')
    ) THEN r.note END AS note
   FROM (rush.assessments a
     CROSS JOIN LATERAL jsonb_to_recordset(a.ratings) r(id text, "criterionId" text, score integer, note text))
  WHERE ((a.source = 'evaluation'::text) AND rush.can_read_compatibility_interview_ratings(a.assignment_id, a.reviewer_id, a.status));

CREATE OR REPLACE FUNCTION rush.q_hash_board (
  p_cycle_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_panel boolean;
  v_manage boolean;
  v_ops boolean;
  v_panel_only boolean;
  v_final boolean;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  v_panel := rush.authz_has('HASH_PANEL_ACCESS', p_cycle_id);
  v_manage := rush.authz_has('MANAGE_CYCLE', p_cycle_id);
  v_ops := rush.authz_has('RECRUITMENT_OPERATIONS', p_cycle_id);
  if not v_panel and not v_manage then raise exception 'forbidden' using errcode = '42501'; end if;
  v_panel_only := v_panel and not v_manage and not v_ops;
  v_final := exists (select 1 from rush.rush_cycles c where c.id = p_cycle_id and c.status = 'DECISION_LOCK');
  return jsonb_build_object(
    'panelOnly', v_panel_only,
    'activeMembersByRole', coalesce((select jsonb_object_agg(r.role, r.n)
        from (select m.role::text as role, count(*) as n from rush.memberships m
              where m.cycle_id = p_cycle_id and m.active group by m.role) r), '{}'::jsonb),
    'impressionCounts', case when v_panel_only then coalesce((
      select jsonb_object_agg(summary.application_id, summary.count)
      from (
        select impression.application_id, count(*)
        from rush.event_impressions impression
        join rush.events event on event.id = impression.event_id and event.cycle_id = p_cycle_id
        join rush.applications application on application.id = impression.application_id and application.cycle_id = p_cycle_id
        where application.status <> 'DRAFT' and not rush.actor_has_application_conflict(application.id)
        group by impression.application_id
      ) summary
    ), '{}'::jsonb) else '{}'::jsonb end,
    'readiness', case when v_panel and v_final then rush.hash_decision_readiness(p_cycle_id) else '{}'::jsonb end,
    'recusalCounts', case when v_panel_only then '{}'::jsonb else coalesce((select jsonb_object_agg(s.application_id, s.n)
        from (select c.application_id, count(*) as n from rush.conflict_declarations c
              join rush.applications a on a.id = c.application_id
              where a.cycle_id = p_cycle_id group by c.application_id) s), '{}'::jsonb) end);
end;
$function$;

CREATE OR REPLACE FUNCTION rush.rate_group_case_applicant (
  target_round_id       text,
  target_application_id text,
  scores                jsonb,
  note                  text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  assignment_row rush.evaluation_assignments%rowtype;
  evaluation_row rush.evaluations%rowtype;
  clean_note text := left(nullif(trim(note), ''), 4000);
  saved_at timestamptz := now();
  edited_at timestamptz;
  scored_count integer;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id for share;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if round_row.kind <> 'GROUP_CASE' then
    raise exception 'not a Group Case round' using errcode = '55000';
  end if;
  if round_row.status <> 'ACTIVE' or (round_row.closes_at is not null and round_row.closes_at < now()) then
    raise exception 'round is not open for grading' using errcode = '55000';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
     or rush.is_active_screening_reviewer(round_row.cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from rush.round_participations participation
    join rush.applications application on application.id = participation.application_id
    where participation.round_id = target_round_id
      and participation.application_id = target_application_id
      and application.cycle_id = round_row.cycle_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
    for share of application
  ) then
    raise exception 'applicant is not in this round' using errcode = '22023';
  end if;
  if exists (
    select 1 from rush.conflict_declarations conflict
    where conflict.declarer_id = actor and conflict.application_id = target_application_id
  ) then raise exception 'conflict declared' using errcode = '42501'; end if;

  select rubric.id into active_rubric_id
  from rush.rubrics rubric
  where rubric.round_id = target_round_id
  order by rubric.version desc
  limit 1;
  if active_rubric_id is null then raise exception 'rubric missing' using errcode = '55000'; end if;

  if scores is null or jsonb_typeof(scores) <> 'object' then
    raise exception 'scores must be an object of criterionId to score' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(scores) entry
    where not exists (
      select 1 from rush.rubric_criteria criterion
      where criterion.rubric_id = active_rubric_id and criterion.id = entry.key
    )
  ) then
    raise exception 'unknown criterion' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(scores) entry
    where entry.value <> 'null'::jsonb and (jsonb_typeof(entry.value) <> 'number' or (entry.value#>>'{}') !~ '^[1-5]$')
  ) then
    raise exception 'scores must be 1 through 5 or null' using errcode = '22023';
  end if;
  select count(*) into scored_count from jsonb_each(scores) entry where entry.value <> 'null'::jsonb;
  -- Clearing the last star on an applicant already graded is a valid save;
  -- an empty first save is not.
  if scored_count = 0 and clean_note is null and not exists (
    select 1
    from rush.evaluations evaluation
    join rush.evaluation_assignments assignment on assignment.id = evaluation.assignment_id
    where assignment.round_id = target_round_id
      and assignment.application_id = target_application_id
      and assignment.evaluator_id = actor
      and evaluation.voided_at is null
  ) then
    raise exception 'pick at least one star' using errcode = '22023';
  end if;

  -- Saving a rating is the acknowledgement; the evaluations trigger insists on one.
  insert into rush.round_calibration_acknowledgements (round_id, rubric_id, evaluator_id)
  values (target_round_id, active_rubric_id, actor)
  on conflict (round_id, rubric_id, evaluator_id) do nothing;

  insert into rush.evaluation_assignments (round_id, application_id, evaluator_id)
  values (target_round_id, target_application_id, actor)
  on conflict (round_id, application_id, evaluator_id) do nothing;
  select * into assignment_row
  from rush.evaluation_assignments assignment
  where assignment.round_id = target_round_id
    and assignment.application_id = target_application_id
    and assignment.evaluator_id = actor
  for update;
  if assignment_row.status = 'LOCKED' then
    raise exception 'round is frozen' using errcode = '55000';
  end if;

  select * into evaluation_row
  from rush.evaluations evaluation
  where evaluation.assignment_id = assignment_row.id
    and evaluation.voided_at is null
  order by evaluation.version desc
  limit 1
  for update;
  if evaluation_row.id is null then
    insert into rush.evaluations (assignment_id, evaluator_id, rubric_id, version, status, evidence, submitted_at)
    values (
      assignment_row.id,
      actor,
      active_rubric_id,
      (select coalesce(max(version), 0) + 1 from rush.evaluations where assignment_id = assignment_row.id),
      'SUBMITTED',
      clean_note,
      saved_at
    )
    returning * into evaluation_row;
  elsif evaluation_row.status in ('DRAFT', 'SUBMITTED') then
    -- The compatibility view masks evidence for readers without identity access.
    update rush.assessments assessment
    set status = 'SUBMITTED',
        evidence = clean_note,
        submitted_at = coalesce(assessment.submitted_at, saved_at),
        updated_at = saved_at
    where assessment.source = 'evaluation' and assessment.source_id = evaluation_row.id
    returning assessment.updated_at into edited_at;
  else
    raise exception 'round is frozen' using errcode = '55000';
  end if;

  perform rush.merge_interview_ratings(evaluation_row.id, (
    select jsonb_agg(jsonb_build_object(
      'criterionId', entry.key, 'score', nullif(entry.value#>>'{}', 'null')::integer
    ))
    from jsonb_each(scores) entry
  ), false);

  update rush.evaluation_assignments
  set status = 'SUBMITTED'
  where id = assignment_row.id and status <> 'SUBMITTED';

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, round_row.cycle_id, 'GROUP_CASE_RATED', 'Application', target_application_id,
          jsonb_build_object('roundId', target_round_id, 'scored', scored_count, 'hasNote', clean_note is not null));

  return jsonb_build_object(
    'applicationId', target_application_id,
    'scores', coalesce((
      select jsonb_object_agg(rating.criterion_id, rating.score)
      from rush.criterion_ratings rating
      where rating.evaluation_id = evaluation_row.id
    ), '{}'::jsonb),
    'note', coalesce(clean_note, ''),
    'savedAt', coalesce(edited_at, evaluation_row.updated_at),
    'quality', (select jsonb_build_object(
      'valid', quality.valid, 'coverage', quality.coverage,
      'observedCount', quality.observed_count, 'criteriaCount', quality.criteria_count,
      'minimumObserved', quality.minimum_observed, 'missingRequired', to_jsonb(quality.missing_required)
    ) from rush.evaluation_observation_quality(evaluation_row.id) quality)
  );
end;
$function$;
