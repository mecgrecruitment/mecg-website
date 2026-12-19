-- Explicit interview enrollments carry their required number of reviewers.
-- Keep the historical default for assignments created before enrollment and
-- the two-review minimum for Speed Dating and Group Case.
create function rush.round_evaluation_requirement(p_round_id text, p_application_id text)
returns integer
language sql stable set search_path = '' as $$
  select coalesce((
    select case when r.kind in ('SPEED_DATING', 'GROUP_CASE') then greatest(e.required_evaluators, 2)
                else coalesce(e.required_evaluators, 2) end
    from rush.rounds r
    left join rush.stage_enrollments e on e.round_id = r.id and e.application_id = p_application_id
      and e.source = 'round_participation' and r.kind <> 'APPLICATION_SCREEN'
    where r.id = p_round_id
  ), 2);
$$;

revoke all on function rush.round_evaluation_requirement(text, text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION rush.round_close_summary (
  target_round_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  result jsonb;
begin
  if rush.actor_id() is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null or not rush.has_cycle_role(round_row.cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Screening has a separate three-review batch/freeze contract. Do not present
  -- two interview evaluations as screening readiness or infer a fake cohort.
  if round_row.kind = 'APPLICATION_SCREEN' then
    raise exception 'use screening batch coverage' using errcode = '55000';
  end if;
  select rubric.id into active_rubric_id from rush.rubrics rubric
    where rubric.round_id = target_round_id order by rubric.version desc limit 1;

  with cohort as (
    select application.id
    from rush.applications application
    where application.cycle_id = round_row.cycle_id
      and application.status not in ('DRAFT','WITHDRAWN')
      and (exists (
        select 1 from rush.stage_enrollments participation
        where participation.source = 'round_participation' and participation.round_id = target_round_id
          and participation.application_id = application.id
      ) or exists (
        select 1 from rush.evaluation_assignments assignment
        where assignment.round_id = target_round_id and assignment.application_id = application.id
      ))
  ), assigned as (
    select assignment.* from rush.evaluation_assignments assignment
    join cohort on cohort.id = assignment.application_id
    where assignment.round_id = target_round_id
  ), submitted as (
    select assignment.application_id, assignment.evaluator_id, evaluation.id,
      evaluation.rubric_id
    from assigned assignment
    join lateral (
      select observation.source_id as id, observation.status, observation.rubric_id
      from rush.assessments observation
      where observation.source = 'evaluation' and observation.assignment_id = assignment.id and observation.voided_at is null
      order by observation.version desc limit 1
    ) evaluation on evaluation.status in ('SUBMITTED','LOCKED')
  ), valid as (
    select distinct submitted.application_id, submitted.evaluator_id
    from submitted
    cross join lateral rush.evaluation_observation_quality(submitted.id) quality
    where quality.valid and submitted.rubric_id = active_rubric_id
      and not exists (
        select 1 from rush.conflict_declarations conflict
        where conflict.application_id = submitted.application_id
          and conflict.declarer_id = submitted.evaluator_id
      )
  ), coverage as (
    select cohort.id, count(valid.evaluator_id) >= rush.round_evaluation_requirement(target_round_id, cohort.id) ready
    from cohort left join valid on valid.application_id = cohort.id
    group by cohort.id
  )
  select jsonb_build_object(
    'roundId', round_row.id,
    'roundStatus', round_row.status::text,
    'checkedAt', statement_timestamp(),
    'applicants', (select count(*) from coverage),
    'applicantsReady', (select count(*) from coverage where ready),
    'applicantsIncomplete', (select count(*) from coverage where not ready),
    'submittedEvaluations', (select count(*) from submitted),
    'validEvaluations', (select count(*) from valid),
    -- Conflict/recusal policy must not hide actual unfinished records. A declared
    -- conflict excludes merit validity, but an open record still closes at freeze.
    'openAssignments', (select count(*) from assigned where status in ('ASSIGNED','IN_PROGRESS'))
  ) into result;
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION rush.transition_blockers (
  p_machine text,
  p_id      text,
  p_to      text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
        'message', format('Only %s active %s to evaluate. Check staffing before grading opens.', v_count, case when v_count = 1 then 'member' else 'members' end),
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
          'message', format('%s %s still need valid evaluations to meet their review requirements.', v_count, case when v_count = 1 then 'applicant' else 'applicants' end),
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
$function$;

CREATE OR REPLACE FUNCTION rush.is_decision_ready (
  target_application_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1 from rush.applications a join rush.rounds r on r.cycle_id = a.cycle_id and r.weight > 0
    where a.id = target_application_id and a.status not in ('DRAFT', 'WITHDRAWN')
  ) and not exists (
    select 1 from rush.decision_evidence_rounds(target_application_id) r
    where r.status not in ('FROZEN', 'FINALIZED') or r.valid_locked_evaluations < rush.round_evaluation_requirement(r.round_id, target_application_id)
  );
$function$;

CREATE OR REPLACE FUNCTION rush.decision_evidence_diagnostics (
  target_application_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare application_row rush.applications%rowtype; round_items jsonb; blockers jsonb := '[]'::jsonb;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into application_row from rush.applications where id = target_application_id;
  if application_row.id is null or not rush.has_cycle_role(application_row.cycle_id, array['PANEL','OWNER']::rush.member_role[])
    then raise exception 'application unavailable' using errcode = '42501'; end if;
  if exists (select 1 from rush.conflict_declarations conflict where conflict.application_id = target_application_id
    and conflict.declarer_id = rush.actor_id()) then raise exception 'conflict declared' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'roundId', r.round_id, 'roundName', r.round_name, 'kind', r.kind, 'status', r.status,
    'validLockedEvaluations', r.valid_locked_evaluations, 'requiredEvaluations', requirement.review_count,
    'missingRequiredCriteria', to_jsonb(r.missing_required_criteria),
    'blockers', (case when r.status not in ('FROZEN','FINALIZED') then '["ROUND_NOT_CLOSED"]'::jsonb else '[]'::jsonb end)
      || (case when r.valid_locked_evaluations < requirement.review_count then '["VALID_LOCKED_EVALUATIONS_MISSING"]'::jsonb else '[]'::jsonb end)
  ) order by r.round_name, r.round_id), '[]'::jsonb) into round_items
  from rush.decision_evidence_rounds(target_application_id) r
  cross join lateral (select rush.round_evaluation_requirement(r.round_id, target_application_id) as review_count) requirement;
  if jsonb_array_length(round_items) = 0 then blockers := blockers || '["NO_REQUIRED_ROUNDS"]'::jsonb; end if;
  if application_row.status in ('DRAFT','WITHDRAWN') then blockers := blockers || '["APPLICATION_INELIGIBLE"]'::jsonb; end if;
  return jsonb_build_object('applicationId', application_row.id, 'applicationStatus', application_row.status,
    'ready', rush.is_decision_ready(target_application_id), 'blockers', blockers, 'rounds', round_items);
end $function$;

CREATE OR REPLACE FUNCTION rush.group_case_results (
  target_round_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  result jsonb;
  scores_visible boolean;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['BOARD','PANEL','OWNER']::rush.member_role[]) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  if round_row.kind <> 'GROUP_CASE' then
    raise exception 'not a Group Case round' using errcode = '55000';
  end if;

  scores_visible := rush.peer_scores_released(round_row.status);

  select rubric.id into active_rubric_id
  from rush.rubrics rubric where rubric.round_id = target_round_id
  order by rubric.version desc limit 1;

  with criterion as (
    select criterion.id, criterion.key, criterion.name, criterion.weight, criterion.position, criterion.required
    from rush.rubric_criteria criterion
    where criterion.rubric_id = active_rubric_id
  ),
  applicant as (
    select
      application.id,
      pnm.name,
      application.status::text status,
      rush.round_evaluation_requirement(target_round_id, application.id) required_evaluators,
      (
        select case_group.name
        from rush.case_group_members membership
        join rush.case_groups case_group on case_group.id = membership.group_id
        where membership.application_id = application.id
          and case_group.cycle_id = round_row.cycle_id
        order by case_group.name, case_group.id
        limit 1
      ) group_name
    from rush.stage_enrollments participation
    join rush.applications application on application.id = participation.application_id
    join rush.pnms pnm on pnm.id = application.pnm_id
    where participation.source = 'round_participation' and participation.round_id = target_round_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
      and not exists (select 1 from rush.conflict_declarations conflict
        where conflict.application_id = application.id and conflict.declarer_id = actor)
  ),
  evaluated as (
    select
      applicant.id application_id,
      assignment.evaluator_id,
      profile.display_name evaluator_name,
      evaluation.id evaluation_id,
      evaluation.submitted_at,
      evaluation.updated_at,
      nullif(trim(evaluation.evidence), '') note
    from applicant
    join rush.evaluation_assignments assignment
      on assignment.round_id = target_round_id
     and assignment.application_id = applicant.id
    join rush.profiles profile on profile.id = assignment.evaluator_id
    join lateral (
      select evaluation.id, evaluation.submitted_at, evaluation.updated_at, evaluation.evidence, evaluation.status, evaluation.rubric_id
      from rush.evaluations evaluation
      where evaluation.assignment_id = assignment.id
        and evaluation.voided_at is null
      order by evaluation.version desc
      limit 1
    ) evaluation on true
    where evaluation.status in ('SUBMITTED', 'LOCKED') and evaluation.rubric_id = active_rubric_id
      and not exists (select 1 from rush.conflict_declarations conflict
      where conflict.application_id = applicant.id and conflict.declarer_id = assignment.evaluator_id)
  ),
  -- One row per evaluation x rubric criterion; a criterion the grader never touched reads as null.
  rated as (
    select evaluated.application_id, evaluated.evaluation_id, criterion.id criterion_id, criterion.weight, rating.score
    from evaluated
    cross join criterion
    left join rush.criterion_ratings rating
      on rating.evaluation_id = evaluated.evaluation_id
     and rating.criterion_id = criterion.id
  ),
  scored as (
    select
      evaluated.application_id,
      evaluated.evaluator_id,
      evaluated.evaluator_name,
      evaluated.evaluation_id,
      evaluated.submitted_at,
      evaluated.updated_at,
      evaluated.note,
      quality.weighted,
      quality.valid,
      quality.coverage,
      quality.minimum_observed,
      quality.missing_required,
      count(rated.score)::integer scored_count,
      count(*)::integer criteria_count,
      jsonb_object_agg(rated.criterion_id, rated.score) scores
    from evaluated
    join rated on rated.evaluation_id = evaluated.evaluation_id
    cross join lateral rush.evaluation_observation_quality(evaluated.evaluation_id) quality
    group by evaluated.application_id, evaluated.evaluator_id, evaluated.evaluator_name, evaluated.evaluation_id,
      evaluated.submitted_at, evaluated.updated_at, evaluated.note, quality.weighted, quality.valid,
      quality.coverage, quality.minimum_observed, quality.missing_required
    -- Keep notes and partial scores as saved evidence; neither implies a valid evaluation.
    having count(rated.score) > 0 or evaluated.note is not null
  ),
  criterion_mean as (
    select application_id, jsonb_object_agg(criterion_id, round(mean, 2)) means
    from (
      select rated.application_id, rated.criterion_id, avg(rated.score) mean
      from rated
      where scores_visible
      group by rated.application_id, rated.criterion_id
    ) per_criterion
    group by application_id
  ),
  stats as (
    select
      scored.application_id,
      count(*) filter (where valid)::integer evaluation_count,
      count(*)::integer saved_count,
      case when count(distinct evaluator_id) filter (where valid) >= applicant.required_evaluators
        and scores_visible then round(avg(weighted) filter (where valid), 1) end mean,
      case when count(distinct evaluator_id) filter (where valid) < applicant.required_evaluators then 'PENDING'
        when scores_visible and (max(weighted) filter (where valid) - min(weighted) filter (where valid)) * 100 / 32 >= 25 then 'REVIEW'
        else 'COMPLETE' end completion_status,
      jsonb_agg(jsonb_build_object(
        'evaluatorId', evaluator_id,
        'evaluatorName', evaluator_name,
        'weighted', case when scores_visible then round(weighted, 1) end,
        'valid', valid,
        'coverage', coverage,
        'minimumObserved', minimum_observed,
        'missingRequired', to_jsonb(missing_required),
        'scoredCount', scored_count,
        'criteriaCount', criteria_count,
        'scores', case when scores_visible then scores else '{}'::jsonb end,
        'note', case when scores_visible then coalesce(note, '') else '' end,
        'submittedAt', submitted_at
      ) order by updated_at desc, evaluator_name) evaluations
    from scored
    join applicant on applicant.id = scored.application_id
    group by scored.application_id, applicant.required_evaluators
  ),
  grader as (
    select
      evaluator_id,
      evaluator_name,
      count(*) filter (where valid)::integer evaluation_count,
      count(*)::integer saved_count,
      case when scores_visible then round(avg(weighted) filter (where valid), 1) end mean,
      count(note)::integer note_count
    from scored
    group by evaluator_id, evaluator_name
  ),
  ranked as (
    select
      applicant.id,
      applicant.name,
      applicant.status,
      applicant.group_name,
      applicant.required_evaluators,
      coalesce(stats.evaluation_count, 0) evaluation_count,
      coalesce(stats.saved_count, 0) saved_count,
      coalesce(stats.completion_status, 'PENDING') completion_status,
      stats.mean,
      coalesce(criterion_mean.means, '{}'::jsonb) criterion_means,
      coalesce(stats.evaluations, '[]'::jsonb) evaluations
    from applicant
    left join stats on stats.application_id = applicant.id
    left join criterion_mean on criterion_mean.application_id = applicant.id
  )
  select jsonb_build_object(
    'roundId', round_row.id,
    'roundName', round_row.name,
    'roundStatus', round_row.status::text,
    'scoresVisible', scores_visible,
    'criteria', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', criterion.id, 'key', criterion.key, 'name', criterion.name,
        'weight', criterion.weight, 'position', criterion.position, 'required', criterion.required
      ) order by criterion.position, criterion.id)
      from criterion
    ), '[]'::jsonb),
    'summary', (
      select jsonb_build_object(
        'applicants', count(*),
        'graded', count(*) filter (where evaluation_count >= required_evaluators),
        'saved', count(*) filter (where saved_count > 0),
        'savedEvaluations', coalesce(sum(saved_count), 0),
        'graders', (select count(*) from grader),
        'evaluations', coalesce(sum(evaluation_count), 0)
      )
      from ranked
    ),
    'applicants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'applicationId', id,
        'name', name,
        'status', status,
        'groupName', group_name,
        'count', evaluation_count,
        'requiredEvaluations', required_evaluators,
        'savedCount', saved_count,
        'completionStatus', completion_status,
        'mean', mean,
        'criterionMeans', criterion_means,
        'evaluations', evaluations
      ) order by mean desc nulls last, name, id)
      from ranked
    ), '[]'::jsonb),
    'graders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'evaluatorId', evaluator_id,
        'evaluatorName', evaluator_name,
        'count', evaluation_count,
        'savedCount', saved_count,
        'mean', mean,
        'notes', note_count
      ) order by evaluation_count desc, evaluator_name, evaluator_id)
      from grader
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$function$;
