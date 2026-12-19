-- Enrollment is an explicit cohort record. Screening reads retain the batch's
-- publication state so draft or frozen packets do not become active work.
create view rush.stage_enrollments as
select 'round_participation'::text source, participation.id source_id, round.cycle_id,
  participation.round_id, participation.application_id, participation.rubric_id,
  participation.required_evaluators, participation.advanced_at enrolled_at,
  null::text screening_batch_id, null::text screening_batch_status, null::text candidate_code
from rush.round_participations participation
join rush.rounds round on round.id = participation.round_id
join rush.applications application on application.id = participation.application_id and application.cycle_id = round.cycle_id
union all
select 'screening_packet', packet.id, batch.cycle_id, rubric.round_id, packet.application_id,
  batch.rubric_id, batch.reviews_per_application, packet.created_at,
  batch.id, batch.status, packet.candidate_code
from rush.screening_packets packet
join rush.screening_batches batch on batch.id = packet.batch_id
join rush.rubrics rubric on rubric.id = batch.rubric_id
join rush.rounds round on round.id = rubric.round_id and round.cycle_id = batch.cycle_id
join rush.applications application on application.id = packet.application_id and application.cycle_id = batch.cycle_id;

-- Consumers must keep their existing per-cycle, per-reviewer and blind access checks.
revoke all on table rush.stage_enrollments from public, anon, authenticated, service_role;
grant select on table rush.stage_enrollments to service_role;

CREATE OR REPLACE FUNCTION rush.my_screening_queue(target_cycle_id text) RETURNS TABLE(assignment_id text, candidate_code text, assignment_status text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select a.id, enrollment.candidate_code, a.status
  from rush.screening_assignments a
  join rush.stage_enrollments enrollment on enrollment.source = 'screening_packet' and enrollment.source_id = a.packet_id
  join rush.screening_reviewers sr on sr.batch_id = enrollment.screening_batch_id and sr.reviewer_id = a.reviewer_id and sr.active
  where enrollment.cycle_id = target_cycle_id
    and enrollment.screening_batch_status = 'PUBLISHED'
    and a.reviewer_id = rush.actor_id()
    and rush.is_eligible_screening_reviewer(enrollment.cycle_id, rush.actor_id())
  order by enrollment.candidate_code;
$$;

CREATE OR REPLACE FUNCTION rush.my_speed_dating_roster(target_round_id text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  active_criterion_id text;
  applicant_items jsonb;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if round_row.kind <> 'SPEED_DATING' then
    raise exception 'not a Speed Dating round' using errcode = '55000';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
     or rush.is_active_screening_reviewer(round_row.cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select rubric.id into active_rubric_id
  from rush.rubrics rubric
  where rubric.round_id = target_round_id
  order by rubric.version desc
  limit 1;
  select criterion.id into active_criterion_id
  from rush.rubric_criteria criterion
  where criterion.rubric_id = active_rubric_id
  order by criterion.position
  limit 1;

  applicant_items := coalesce((
    select jsonb_agg(jsonb_build_object(
      'applicationId', application.id,
      'name', pnm.name,
      'score', mine.score,
      'note', coalesce(mine.note, ''),
      'session', mine.session,
      'savedAt', mine.saved_at
    ) order by pnm.name, application.id)
    from rush.stage_enrollments participation
    join rush.applications application on application.id = participation.application_id
    join rush.pnms pnm on pnm.id = application.pnm_id
    left join lateral (
      select rating.score, rating.note, evaluation.session, evaluation.updated_at saved_at
      from rush.evaluation_assignments assignment
      join lateral (
        select candidate.ratings, candidate.session, candidate.updated_at
        from rush.assessments candidate
        where candidate.source = 'evaluation' and candidate.assignment_id = assignment.id
          and candidate.voided_at is null
          and candidate.status in ('SUBMITTED', 'LOCKED')
        order by candidate.version desc
        limit 1
      ) evaluation on true
      join lateral jsonb_to_recordset(evaluation.ratings) rating("criterionId" text, score integer, note text)
        on rating."criterionId" = active_criterion_id
      where assignment.round_id = target_round_id
        and assignment.application_id = application.id
        and assignment.evaluator_id = actor
    ) mine on true
    where participation.source = 'round_participation' and participation.round_id = target_round_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
      and not exists (
        select 1 from rush.conflict_declarations conflict
        where conflict.application_id = application.id and conflict.declarer_id = actor
      )
  ), '[]'::jsonb);

  return jsonb_build_object(
    'roundId', round_row.id,
    'roundName', round_row.name,
    'roundStatus', round_row.status::text,
    'criterion', (
      select jsonb_build_object(
        'id', criterion.id,
        'name', criterion.name,
        'description', criterion.description
      )
      from rush.rubric_criteria criterion
      where criterion.id = active_criterion_id
    ),
    'rubricReady', active_rubric_id is not null and (
      select count(*) = 1
        and max(criterion.weight) = 100
        and bool_and(criterion.required)
      from rush.rubric_criteria criterion
      where criterion.rubric_id = active_rubric_id
    ),
    'progress', jsonb_build_object(
      'scored', (
        select count(*) from jsonb_array_elements(applicant_items) item
        where item->'score' <> 'null'::jsonb
      ),
      'total', jsonb_array_length(applicant_items)
    ),
    'applicants', applicant_items
  );
end;
$$;

CREATE OR REPLACE FUNCTION rush.group_case_roster(target_round_id text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  can_see_speed_dating boolean;
  sd_round_id text;
  sd_scores jsonb := '{}'::jsonb;
  criteria jsonb;
  group_items jsonb;
  total_count integer;
  scored_count integer;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if round_row.kind <> 'GROUP_CASE' then
    raise exception 'not a Group Case round' using errcode = '55000';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
     or rush.is_active_screening_reviewer(round_row.cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select rubric.id into active_rubric_id
  from rush.rubrics rubric where rubric.round_id = target_round_id
  order by rubric.version desc limit 1;
  criteria := coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', criterion.id, 'name', criterion.name, 'description', criterion.description,
      'weight', criterion.weight, 'required', criterion.required
    ) order by criterion.position, criterion.id)
    from rush.rubric_criteria criterion where criterion.rubric_id = active_rubric_id
  ), '[]'::jsonb);

  can_see_speed_dating := rush.has_cycle_role(round_row.cycle_id, array['BOARD','PANEL','OWNER']::rush.member_role[]);
  if can_see_speed_dating then
    select id into sd_round_id
    from rush.rounds
    where cycle_id = round_row.cycle_id and kind = 'SPEED_DATING'
    order by created_at desc
    limit 1;
    if sd_round_id is not null then
      select coalesce(jsonb_object_agg(
        item->>'applicationId',
        jsonb_build_object('adjusted', item->'adjusted', 'mean', item->'mean', 'count', item->'count')
      ), '{}'::jsonb) into sd_scores
      from jsonb_array_elements(rush.speed_dating_results(sd_round_id)->'applicants') item;
    end if;
  end if;

  group_items := coalesce((
    with row_data as (
      select
        application.id application_id,
        pnm.name,
        case_group.id group_id,
        coalesce(case_group.name, 'Not in a group') group_name,
        coalesce((
          select jsonb_object_agg(rating."criterionId", rating.score)
          from jsonb_to_recordset(evaluation.ratings) rating("criterionId" text, score integer)
        ), '{}'::jsonb) scores,
        coalesce(evaluation.evidence, '') note,
        evaluation.updated_at saved_at,
        case when evaluation.rubric_id = active_rubric_id then (select jsonb_build_object(
      'valid', quality.valid, 'coverage', quality.coverage,
      'observedCount', quality.observed_count, 'criteriaCount', quality.criteria_count,
      'minimumObserved', quality.minimum_observed, 'missingRequired', to_jsonb(quality.missing_required)
    ) from rush.evaluation_observation_quality(evaluation.source_id) quality) end quality
      from rush.stage_enrollments participation
      join rush.applications application on application.id = participation.application_id
      join rush.pnms pnm on pnm.id = application.pnm_id
      left join rush.case_group_members membership on membership.application_id = application.id
      left join rush.case_groups case_group
        on case_group.id = membership.group_id and case_group.cycle_id = round_row.cycle_id
      left join rush.evaluation_assignments mine
        on mine.round_id = target_round_id
       and mine.application_id = application.id
       and mine.evaluator_id = actor
      left join lateral (
        select assessment.* from rush.assessments assessment
        where assessment.source = 'evaluation' and assessment.assignment_id = mine.id and assessment.voided_at is null
        order by assessment.version desc limit 1
      ) evaluation on true
      where participation.source = 'round_participation' and participation.round_id = target_round_id
        and application.status not in ('DRAFT', 'WITHDRAWN')
        and not exists (
          select 1 from rush.conflict_declarations conflict
          where conflict.application_id = application.id and conflict.declarer_id = actor
        )
    )
    select jsonb_agg(jsonb_build_object(
      'groupId', grouped.group_id,
      'groupName', grouped.group_name,
      'applicants', grouped.applicants
    ) order by grouped.group_id is null, grouped.group_name, grouped.group_id)
    from (
      select
        row_data.group_id,
        row_data.group_name,
        jsonb_agg(jsonb_build_object(
          'applicationId', row_data.application_id,
          'name', row_data.name,
          'scores', row_data.scores,
          'note', row_data.note,
          'savedAt', row_data.saved_at,
          'quality', row_data.quality,
          'speedDating', case when can_see_speed_dating then sd_scores->row_data.application_id end
        ) order by row_data.name, row_data.application_id) applicants
      from row_data
      group by row_data.group_id, row_data.group_name
    ) grouped
  ), '[]'::jsonb);

  select count(*), count(*) filter (where exists (
    select 1 from jsonb_each(applicant->'scores') entry where entry.value <> 'null'::jsonb
  )) into total_count, scored_count
  from jsonb_array_elements(group_items) case_group, jsonb_array_elements(case_group->'applicants') applicant;

  return jsonb_build_object(
    'roundId', round_row.id,
    'roundName', round_row.name,
    'roundStatus', round_row.status::text,
    'canSeeSpeedDating', can_see_speed_dating,
    'criteria', criteria,
    'progress', jsonb_build_object('scored', scored_count, 'total', total_count),
    'groups', group_items
  );
end;
$$;

CREATE OR REPLACE FUNCTION rush.round_close_summary(target_round_id text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
    select cohort.id, count(valid.evaluator_id) >= 2 ready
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
$$;


CREATE OR REPLACE FUNCTION rush.group_case_results(target_round_id text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
      application_id,
      count(*) filter (where valid)::integer evaluation_count,
      count(*)::integer saved_count,
      case when count(distinct evaluator_id) filter (where valid) >= 2
        and scores_visible then round(avg(weighted) filter (where valid), 1) end mean,
      case when count(distinct evaluator_id) filter (where valid) < 2 then 'PENDING'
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
    group by application_id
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
        'graded', count(*) filter (where evaluation_count >= 2),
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
$$;

CREATE OR REPLACE FUNCTION rush.speed_dating_results(target_round_id text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  result jsonb;
  scores_visible boolean;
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
        'name', name,
        'status', status,
        'mean', mean,
        'median', median,
        'count', score_count,
        'stddev', sd,
        'adjusted', adjusted,
        'histogram', histogram,
        'thin', thin,
        'split', split,
        'scores', scores
      ) order by adjusted desc nulls last, mean desc nulls last, name, id)
      from ranked
    ), '[]'::jsonb),
    'graders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'evaluatorId', evaluator_id,
        'evaluatorName', evaluator_name,
        'count', score_count,
        'mean', case when scores_visible then round(mean, 2) end,
        'stddev', case when scores_visible and score_count >= 2 then round(sd, 2) end,
        'notes', note_count
      ) order by score_count desc, evaluator_name, evaluator_id)
      from grader
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;
