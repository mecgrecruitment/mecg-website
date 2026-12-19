-- Keep applicant identities available through ownership, staff roles, or assigned grading.

drop policy pnms_read_internal on rush.pnms;
CREATE POLICY "pnms_read_internal" ON "rush"."pnms"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM rush.applications a
  WHERE ((a.pnm_id = pnms.id) AND (NOT (EXISTS ( SELECT 1
           FROM rush.conflict_declarations c
          WHERE ((c.application_id = a.id) AND (c.declarer_id = ( SELECT rush.actor_id() AS actor_id)))))) AND
            ((a.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role))
            OR
            ((a.cycle_id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) AND (NOT COALESCE((a.cycle_id IN ( SELECT
            rush.actor_active_screening_reviewer_cycles() AS actor_active_screening_reviewer_cycles)), false))) OR ((EXISTS ( SELECT 1
           FROM rush.evaluation_assignments ea
          WHERE ((ea.application_id = a.id) AND (ea.evaluator_id = ( SELECT rush.actor_id() AS actor_id))))) AND
            (NOT COALESCE((a.cycle_id IN ( SELECT rush.actor_active_screening_reviewer_cycles() AS actor_active_screening_reviewer_cycles)), false))))))));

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
  blind boolean;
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
  blind := not rush.has_cycle_capability(round_row.cycle_id, 'CANDIDATE_ACCESS');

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
        'name', case when blind then 'Applicant ' || upper(substr(encode(extensions.digest(id, 'sha256'), 'hex'), 1, 6)) else name end,
        'status', status,
        'groupName', case when not blind then group_name end,
        'count', evaluation_count,
        'requiredEvaluations', required_evaluators,
        'savedCount', saved_count,
        'completionStatus', completion_status,
        'mean', mean,
        'criterionMeans', criterion_means,
        'evaluations', case when blind then '[]'::jsonb else evaluations end
      ) order by mean desc nulls last, case when not blind then name end, id)
      from ranked
    ), '[]'::jsonb),
    'graders', case when blind then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'evaluatorId', evaluator_id,
        'evaluatorName', evaluator_name,
        'count', evaluation_count,
        'savedCount', saved_count,
        'mean', mean,
        'notes', note_count
      ) order by evaluation_count desc, evaluator_name, evaluator_id)
      from grader
    ), '[]'::jsonb) end
  ) into result;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION rush.speed_dating_results (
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
  result jsonb;
  scores_visible boolean;
  blind boolean;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['BOARD','PANEL','OWNER']::rush.member_role[]) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  if round_row.kind <> 'SPEED_DATING' then
    raise exception 'not a Speed Dating round' using errcode = '55000';
  end if;

  scores_visible := rush.peer_scores_released(round_row.status);
  blind := not rush.has_cycle_capability(round_row.cycle_id, 'CANDIDATE_ACCESS');

  with applicant as (
    select application.id, pnm.name, application.status::text status
    from rush.stage_enrollments participation
    join rush.applications application on application.id = participation.application_id
    join rush.pnms pnm on pnm.id = application.pnm_id
    where participation.source = 'round_participation' and participation.round_id = target_round_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
      and not rush.actor_has_application_conflict(application.id)
  ),
  scored as (
    select
      applicant.id application_id,
      assignment.evaluator_id,
      profile.display_name evaluator_name,
      evaluation.submitted_at,
      evaluation.updated_at,
      evaluation.session,
      rating.score,
      nullif(trim(rating.note), '') note
    from applicant
    join rush.evaluation_assignments assignment
      on assignment.round_id = target_round_id
     and assignment.application_id = applicant.id
    join rush.profiles profile on profile.id = assignment.evaluator_id
    join lateral (
      select evaluation.id, evaluation.submitted_at, evaluation.updated_at, evaluation.session
      from rush.evaluations evaluation
      where evaluation.assignment_id = assignment.id
        and evaluation.voided_at is null
        and evaluation.status in ('SUBMITTED', 'LOCKED')
      order by evaluation.version desc
      limit 1
    ) evaluation on true
    join lateral (
      select rating.score, rating.note
      from rush.criterion_ratings rating
      join rush.rubric_criteria criterion on criterion.id = rating.criterion_id
      where rating.evaluation_id = evaluation.id
      order by criterion.position
      limit 1
    ) rating on true
    -- A row with a null score is a note-only save: listed, never counted.
  ),
  grader as (
    select
      evaluator_id,
      evaluator_name,
      count(score)::integer score_count,
      avg(score) mean,
      stddev_pop(score) sd,
      count(note)::integer note_count
    from scored
    group by evaluator_id, evaluator_name
  ),
  normalized as (
    select
      s.*,
      case when g.score_count >= 3 and g.sd > 0 then (s.score - g.mean) / g.sd
           else s.score - g.mean end z
    from scored s
    join grader g on g.evaluator_id = s.evaluator_id
  ),
  stats as (
    select
      application_id,
      count(score)::integer score_count,
      round(avg(score), 2) mean,
      round((percentile_cont(0.5) within group (order by score))::numeric, 1) median,
      case when count(score) >= 2 then round(stddev_pop(score), 2) end sd,
      least(5, greatest(1, round(3 + avg(z), 2))) adjusted,
      jsonb_build_array(
        count(*) filter (where score = 1),
        count(*) filter (where score = 2),
        count(*) filter (where score = 3),
        count(*) filter (where score = 4),
        count(*) filter (where score = 5)
      ) histogram,
      jsonb_agg(jsonb_build_object(
        'evaluatorName', evaluator_name,
        'evaluatorId', evaluator_id,
        'session', session,
        'score', score,
        'note', coalesce(note, ''),
        'submittedAt', submitted_at
      ) order by updated_at desc, evaluator_name) scores
    from normalized
    group by application_id
  ),
  ranked as (
    select
      applicant.id,
      applicant.name,
      applicant.status,
      case when scores_visible then stats.mean end mean,
      case when scores_visible then stats.median end median,
      coalesce(stats.score_count, 0) score_count,
      case when scores_visible then stats.sd end sd,
      case when scores_visible then stats.adjusted end adjusted,
      case when scores_visible then coalesce(stats.histogram, '[0, 0, 0, 0, 0]'::jsonb) else '[]'::jsonb end histogram,
      coalesce(stats.score_count, 0) < 8 thin,
      scores_visible and coalesce(stats.sd >= 1.0, false) split,
      case when scores_visible then coalesce(stats.scores, '[]'::jsonb) else '[]'::jsonb end scores
    from applicant
    left join stats on stats.application_id = applicant.id
  )
  select jsonb_build_object(
    'roundId', round_row.id,
    'roundName', round_row.name,
    'roundStatus', round_row.status::text,
    'scoresVisible', scores_visible,
    'summary', (
      select jsonb_build_object(
        'applicants', count(*),
        'graded', count(*) filter (where score_count > 0),
        'graders', (select count(*) from grader),
        'thin', count(*) filter (where thin),
        'split', count(*) filter (where split),
        'scores', coalesce(sum(score_count), 0)
      )
      from ranked
    ),
    'applicants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'applicationId', id,
        'name', case when blind then 'Applicant ' || upper(substr(encode(extensions.digest(id, 'sha256'), 'hex'), 1, 6)) else name end,
        'status', status,
        'mean', mean,
        'median', median,
        'count', score_count,
        'stddev', sd,
        'adjusted', adjusted,
        'histogram', histogram,
        'thin', thin,
        'split', split,
        'scores', case when blind then '[]'::jsonb else scores end
      ) order by adjusted desc nulls last, mean desc nulls last, case when not blind then name end, id)
      from ranked
    ), '[]'::jsonb),
    'graders', case when blind then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'evaluatorId', evaluator_id,
        'evaluatorName', evaluator_name,
        'count', score_count,
        'mean', case when scores_visible then round(mean, 2) end,
        'stddev', case when scores_visible and score_count >= 2 then round(sd, 2) end,
        'notes', note_count
      ) order by score_count desc, evaluator_name, evaluator_id)
      from grader
    ), '[]'::jsonb) end
  ) into result;

  return result;
end;
$function$;
