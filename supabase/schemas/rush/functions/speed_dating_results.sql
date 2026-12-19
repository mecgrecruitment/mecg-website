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

GRANT EXECUTE ON FUNCTION "rush"."speed_dating_results"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."speed_dating_results"(text) FROM PUBLIC;
