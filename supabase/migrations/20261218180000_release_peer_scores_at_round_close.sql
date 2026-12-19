-- Peer evaluations are released when grading closes. Own work remains readable.
create function rush.peer_scores_released(p_status rush.round_status)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_status in ('FROZEN', 'FINALIZED', 'ARCHIVED');
$$;

revoke all on function rush.peer_scores_released(rush.round_status) from public, anon;
grant execute on function rush.peer_scores_released(rush.round_status) to authenticated, service_role;

-- criterion_ratings already reads through evaluations, so it inherits this gate.
-- The existing policies still decide who can see released peer evaluations.
create policy evaluations_peer_scores_after_close on rush.evaluations
as restrictive for select to authenticated
using (
  evaluator_id = (select rush.actor_id())
  or exists (
    select 1 from rush.evaluation_assignments a
    join rush.rounds r on r.id = a.round_id
    where a.id = evaluations.assignment_id and rush.peer_scores_released(r.status)
  )
);

-- Reporting RPCs are security definers. Preserve the count and coverage fields
-- operators need to close a round, and withhold values and rankings in SQL.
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
    from rush.round_participations participation
    join rush.applications application on application.id = participation.application_id
    join rush.pnms pnm on pnm.id = application.pnm_id
    where participation.round_id = target_round_id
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
    from rush.round_participations participation
    join rush.applications application on application.id = participation.application_id
    join rush.pnms pnm on pnm.id = application.pnm_id
    where participation.round_id = target_round_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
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

CREATE OR REPLACE FUNCTION rush.hash_applicant_notes(target_application_id text) RETURNS TABLE(source text, note text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  open_stage text;
  rule record;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into app_row from rush.applications where id = target_application_id;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  -- No open vote is an empty list, not an error: the phone polls this on
  -- every load, including after the board closes the stage.
  open_stage := rush.current_hash_stage(app_row.cycle_id);
  if open_stage is null then return; end if;
  select * into rule from rush.hash_stage_rule(open_stage);
  if not rush.has_cycle_role(app_row.cycle_id, rule.voter_roles) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not (app_row.status = any(rule.ballot_statuses))
     or app_row.status in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
     or rush.actor_has_application_conflict(app_row.id)
     or not exists (
       select 1 from rush.hash_ballot_openings o where o.application_id = app_row.id and o.stage = open_stage
     )
     or exists (
       select 1 from rush.decisions d where d.application_id = app_row.id
         and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
     ) then return; end if;

  -- Group Case writes its note to evaluations.evidence; Speed Dating writes
  -- it to the single criterion rating (rate_speed_dating_applicant), so read
  -- whichever the round filled in.
  -- No evaluator id, and no timestamps: ordering by a hash of the row id keeps
  -- a note from being lined up against the roster to re-attribute it.
  return query
  select round.kind, written.note
  from rush.evaluation_assignments assignment
  join rush.rounds round
    on round.id = assignment.round_id
   and round.cycle_id = app_row.cycle_id
   and round.kind in ('SPEED_DATING', 'GROUP_CASE')
   and rush.peer_scores_released(round.status)
  join lateral (
    select evaluation.id, evaluation.evidence
    from rush.evaluations evaluation
    where evaluation.assignment_id = assignment.id
      and evaluation.voided_at is null
      and evaluation.status in ('SUBMITTED', 'LOCKED')
    order by evaluation.version desc
    limit 1
  ) evaluation on true
  cross join lateral (
    select coalesce(
      nullif(trim(evaluation.evidence), ''),
      (
        select nullif(trim(rating.note), '')
        from rush.criterion_ratings rating
        join rush.rubric_criteria criterion on criterion.id = rating.criterion_id
        where rating.evaluation_id = evaluation.id
        order by criterion.position
        limit 1
      )
    ) note
  ) written
  where assignment.application_id = app_row.id
    and written.note is not null
  order by round.kind, extensions.digest(evaluation.id, 'sha256');
end;
$$;

CREATE OR REPLACE FUNCTION rush.recruitment_analytics(target_cycle_id text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  target_status rush.cycle_status;
  minimum_cohort constant integer := 5;
  funnel jsonb;
  round_completion jsonb;
  workload jsonb;
  criteria jsonb;
  evaluator_signals jsonb;
begin
  if not rush.has_cycle_role(target_cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'board or owner role required' using errcode = '42501';
  end if;

  select status into target_status from rush.rush_cycles where id = target_cycle_id;
  if target_status is null then
    raise exception 'cycle missing' using errcode = 'P0002';
  end if;
  if target_status not in ('CLOSED','ARCHIVED') then
    return jsonb_build_object('available', false, 'minimumCohort', minimum_cohort);
  end if;

  with reviewed_applications as (
    select distinct ea.application_id
    from rush.evaluation_assignments ea
    join rush.rounds r on r.id = ea.round_id
    join rush.evaluations e on e.assignment_id = ea.id and e.status = 'LOCKED'
    where r.cycle_id = target_cycle_id
    union
    select distinct sp.application_id
    from rush.screening_batches sb
    join rush.screening_packets sp on sp.batch_id = sb.id
    join rush.screening_assignments sa on sa.packet_id = sp.id
    join rush.screening_reviews sr on sr.assignment_id = sa.id
    where sb.cycle_id = target_cycle_id
  ), stages(position, key, label, count) as (
    values
      (1, 'started', 'Started', (select count(*) from rush.applications where cycle_id = target_cycle_id)),
      (2, 'submitted', 'Submitted', (select count(*) from rush.applications where cycle_id = target_cycle_id and submitted_at is not null)),
      (3, 'reviewed', 'Reviewed', (select count(*) from reviewed_applications)),
      (4, 'decided', 'Decision released', (select count(distinct application_id) from rush.decisions where cycle_id = target_cycle_id and status = 'RELEASED')),
      (5, 'offered', 'Offered', (select count(distinct application_id) from rush.decisions where cycle_id = target_cycle_id and status = 'RELEASED' and outcome = 'OFFER')),
      (6, 'accepted', 'Accepted', (select count(*) from rush.applications where cycle_id = target_cycle_id and offer_response = 'ACCEPTED'))
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'label', label, 'count', count) order by position), '[]'::jsonb)
  into funnel from stages;

  with assignment_records as (
    select r.id as round_id, ea.application_id, ea.evaluator_id,
      exists (select 1 from rush.evaluations e where e.assignment_id = ea.id and e.status = 'LOCKED') as completed
    from rush.rounds r
    join rush.evaluation_assignments ea on ea.round_id = r.id
    where r.cycle_id = target_cycle_id
    union all
    select r.id, sp.application_id, sa.reviewer_id,
      exists (select 1 from rush.screening_reviews sr where sr.assignment_id = sa.id) as completed
    from rush.screening_batches sb
    join rush.rubrics rubric on rubric.id = sb.rubric_id
    join rush.rounds r on r.id = rubric.round_id
    join rush.screening_packets sp on sp.batch_id = sb.id
    join rush.screening_assignments sa on sa.packet_id = sp.id
    where sb.cycle_id = target_cycle_id
  ), per_round as (
    select r.id, r.name, r.created_at,
      count(ar.evaluator_id)::integer as assigned,
      count(ar.evaluator_id) filter (where ar.completed)::integer as completed,
      count(distinct ar.application_id)::integer as applicant_count
    from rush.rounds r
    left join assignment_records ar on ar.round_id = r.id
    where r.cycle_id = target_cycle_id
    group by r.id, r.name, r.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'roundName', name,
    'assigned', assigned,
    'completed', completed,
    'applicantCount', applicant_count,
    'completionRate', case when assigned = 0 then null else round((completed::numeric / assigned) * 100, 1) end
  ) order by created_at), '[]'::jsonb)
  into round_completion from per_round;

  with assignment_records as (
    select ea.evaluator_id, ea.id as assignment_id,
      exists (select 1 from rush.evaluations e where e.assignment_id = ea.id and e.status = 'LOCKED') as completed
    from rush.evaluation_assignments ea
    join rush.rounds r on r.id = ea.round_id
    where r.cycle_id = target_cycle_id
    union all
    select sa.reviewer_id, sa.id,
      exists (select 1 from rush.screening_reviews sr where sr.assignment_id = sa.id) as completed
    from rush.screening_batches sb
    join rush.screening_packets sp on sp.batch_id = sb.id
    join rush.screening_assignments sa on sa.packet_id = sp.id
    where sb.cycle_id = target_cycle_id
  ), per_evaluator as (
    select evaluator_id, count(*)::integer as assigned,
      count(*) filter (where completed)::integer as completed
    from assignment_records
    group by evaluator_id
  ), workload_summary as (
    select count(*)::integer as evaluator_count,
      percentile_cont(0.5) within group (order by assigned)::numeric as median_assignments
    from per_evaluator
  ), buckets as (
    select case when assigned <= 4 then 1 when assigned <= 9 then 2 when assigned <= 14 then 3 else 4 end as position,
      case when assigned <= 4 then '1–4' when assigned <= 9 then '5–9' when assigned <= 14 then '10–14' else '15+' end as label,
      count(*)::integer as evaluator_count
    from per_evaluator
    group by 1, 2
  )
  select case when evaluator_count < minimum_cohort then
    jsonb_build_object('suppressed', true, 'evaluatorCount', evaluator_count, 'minimumCohort', minimum_cohort)
  else jsonb_build_object(
    'suppressed', false,
    'evaluatorCount', evaluator_count,
    'medianAssignments', round(median_assignments, 1),
    'buckets', (select coalesce(jsonb_agg(jsonb_build_object('label', label, 'evaluatorCount', evaluator_count) order by position), '[]'::jsonb) from buckets)
  ) end
  into workload from workload_summary;

  with rating_rows as (
    select r.id as round_id, r.name as round_name, rc.key as criterion_key, rc.name as criterion_name, cr.score::numeric as score
    from rush.criterion_ratings cr
    join rush.evaluations e on e.id = cr.evaluation_id and e.status = 'LOCKED'
    join rush.evaluation_assignments ea on ea.id = e.assignment_id
    join rush.rounds r on r.id = ea.round_id
    join rush.rubric_criteria rc on rc.id = cr.criterion_id
    where r.cycle_id = target_cycle_id and rush.peer_scores_released(r.status) and cr.score is not null
    union all
    select r.id, r.name, rc.key, rc.name, srating.score::numeric
    from rush.screening_ratings srating
    join rush.screening_reviews sreview on sreview.id = srating.review_id
    join rush.screening_assignments sa on sa.id = sreview.assignment_id
    join rush.screening_packets sp on sp.id = sa.packet_id
    join rush.screening_batches sb on sb.id = sp.batch_id
    join rush.rubrics rubric on rubric.id = sb.rubric_id
    join rush.rounds r on r.id = rubric.round_id
    join rush.rubric_criteria rc on rc.id = srating.criterion_id
    where sb.cycle_id = target_cycle_id and sb.status = 'FROZEN'
  ), aggregates as (
    select round_id, round_name, criterion_key, criterion_name,
      count(*)::integer as rating_count,
      avg(score) as average_score,
      stddev_samp(score) as score_spread
    from rating_rows
    group by round_id, round_name, criterion_key, criterion_name
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'roundName', round_name,
    'criterionName', criterion_name,
    'ratingCount', rating_count,
    'suppressed', rating_count < minimum_cohort,
    'average', case when rating_count < minimum_cohort then null else round(average_score, 2) end,
    'spread', case when rating_count < minimum_cohort then null else round(score_spread, 2) end
  ) order by round_name, criterion_name), '[]'::jsonb)
  into criteria from aggregates;

  with composite_rows as (
    select e.id, e.evaluator_id, coalesce(e.submitted_at, e.updated_at) as submitted_at,
      sum(cr.score::numeric * rc.weight) / nullif(sum(rc.weight) filter (where cr.score is not null), 0) as composite
    from rush.evaluations e
    join rush.evaluation_assignments ea on ea.id = e.assignment_id
    join rush.rounds r on r.id = ea.round_id
    join rush.criterion_ratings cr on cr.evaluation_id = e.id
    join rush.rubric_criteria rc on rc.id = cr.criterion_id
    where r.cycle_id = target_cycle_id and rush.peer_scores_released(r.status)
      and e.status = 'LOCKED' and cr.score is not null
    group by e.id, e.evaluator_id, e.submitted_at, e.updated_at
    union all
    select sreview.id, sreview.reviewer_id, sreview.submitted_at,
      sum(srating.score::numeric * rc.weight) / nullif(sum(rc.weight), 0) as composite
    from rush.screening_reviews sreview
    join rush.screening_assignments sa on sa.id = sreview.assignment_id
    join rush.screening_packets sp on sp.id = sa.packet_id
    join rush.screening_batches sb on sb.id = sp.batch_id
    join rush.screening_ratings srating on srating.review_id = sreview.id
    join rush.rubric_criteria rc on rc.id = srating.criterion_id
    where sb.cycle_id = target_cycle_id and sb.status = 'FROZEN'
    group by sreview.id, sreview.reviewer_id, sreview.submitted_at
  ), sequenced as (
    select *,
      row_number() over (partition by evaluator_id order by submitted_at, id) as position,
      count(*) over (partition by evaluator_id) as total
    from composite_rows
    where composite is not null
  ), per_evaluator as (
    select evaluator_id,
      stddev_samp(composite) as consistency_spread,
      abs(avg(composite) filter (where position > total / 2) - avg(composite) filter (where position <= total / 2)) as absolute_drift
    from sequenced
    where total >= 6
    group by evaluator_id
  ), signal_summary as (
    select count(*)::integer as evaluator_count,
      percentile_cont(0.5) within group (order by consistency_spread)::numeric as median_consistency,
      percentile_cont(0.5) within group (order by absolute_drift)::numeric as median_absolute_drift,
      count(*) filter (where consistency_spread >= 0.8)::integer as high_variance_count,
      count(*) filter (where absolute_drift >= 0.5)::integer as high_drift_count
    from per_evaluator
  )
  select case when evaluator_count < minimum_cohort then
    jsonb_build_object('suppressed', true, 'evaluatorCount', evaluator_count, 'minimumCohort', minimum_cohort)
  else jsonb_build_object(
    'suppressed', false,
    'evaluatorCount', evaluator_count,
    'medianConsistency', round(median_consistency, 2),
    'medianAbsoluteDrift', round(median_absolute_drift, 2),
    'highVarianceCount', high_variance_count,
    'highDriftCount', high_drift_count
  ) end
  into evaluator_signals from signal_summary;

  return jsonb_build_object(
    'available', true,
    'minimumCohort', minimum_cohort,
    'funnel', funnel,
    'rounds', round_completion,
    'workload', workload,
    'criteria', criteria,
    'evaluatorSignals', evaluator_signals,
    'advisoryOnly', true
  );
end;
$$;
