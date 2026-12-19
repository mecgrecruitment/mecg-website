CREATE OR REPLACE FUNCTION rush.submit_evaluation (
  target_assignment_id text,
  submitted_ratings    jsonb,
  submitted_evidence   text  DEFAULT NULL::text
)
  RETURNS TABLE (
    evaluation_id text,
    score         numeric
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  assignment_row rush.evaluation_assignments%rowtype;
  round_row rush.rounds%rowtype;
  v_rubric_id text;
  expected_count integer;
  received_count integer;
  minimum_observed integer;
  observed_count integer;
  total_weight numeric;
  observed_weight numeric;
  weighted_score numeric;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if jsonb_typeof(submitted_ratings) <> 'array' then raise exception 'ratings must be an array' using errcode = '22023'; end if;
  select * into assignment_row from rush.evaluation_assignments where id = target_assignment_id for update;
  if assignment_row.id is null or assignment_row.evaluator_id <> actor then raise exception 'assignment not found' using errcode = 'P0002'; end if;
  select * into round_row from rush.rounds where id = assignment_row.round_id for share;
  if assignment_row.status <> 'ASSIGNED' or round_row.status <> 'ACTIVE' or (round_row.closes_at is not null and round_row.closes_at < now()) then
    raise exception 'assignment closed' using errcode = '55000';
  end if;
  if not exists (
    select 1 from rush.applications application
    where application.id = assignment_row.application_id
      and application.cycle_id = round_row.cycle_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
    for share of application
  ) then
    raise exception 'applicant is not eligible for evaluation' using errcode = '22023';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[]) then
    raise exception 'role revoked' using errcode = '42501';
  end if;
  if exists (select 1 from rush.conflict_declarations where application_id = assignment_row.application_id and declarer_id = actor) then
    raise exception 'conflict declared' using errcode = '42501';
  end if;
  if exists (select 1 from rush.evaluations where assignment_id = target_assignment_id and status in ('SUBMITTED','LOCKED')) then
    raise exception 'already submitted' using errcode = '23505';
  end if;
  select id, minimum_observed_criteria into v_rubric_id, minimum_observed
  from rush.rubrics where round_id = round_row.id order by version desc limit 1;
  if v_rubric_id is null then raise exception 'rubric missing' using errcode = '55000'; end if;

  with input as (
    select x->>'criterionId' criterion_id
    from jsonb_array_elements(submitted_ratings) x
  )
  select count(*), count(distinct criterion_id) into received_count, expected_count from input;
  select count(*) into expected_count from rush.rubric_criteria where rubric_id = v_rubric_id;
  if received_count <> expected_count or exists (
    select 1 from jsonb_array_elements(submitted_ratings) x
    where not exists (select 1 from rush.rubric_criteria c where c.rubric_id = v_rubric_id and c.id = x->>'criterionId')
  ) or (select count(distinct x->>'criterionId') from jsonb_array_elements(submitted_ratings) x) <> expected_count then
    raise exception 'every criterion must appear exactly once' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(submitted_ratings) x where x->'score' <> 'null'::jsonb and ((x->>'score') !~ '^[1-5]$')) then
    raise exception 'scores must be 1 through 5 or null' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(submitted_ratings) x where (x->>'score') in ('1','2','5') and trim(coalesce(x->>'note','')) = '') then
    raise exception 'extreme scores require notes' using errcode = '22023';
  end if;
  with input as (
    select x->>'criterionId' criterion_id, nullif(x->>'score','')::integer score_value
    from jsonb_array_elements(submitted_ratings) x
  )
  select sum(c.weight),
    sum(c.weight) filter (where i.score_value is not null),
    count(*) filter (where i.score_value is not null),
    100 * sum(c.weight * ((i.score_value - 1)::numeric / 4)) filter (where i.score_value is not null)
      / nullif(sum(c.weight) filter (where i.score_value is not null), 0)
  into total_weight, observed_weight, observed_count, weighted_score
  from rush.rubric_criteria c join input i on i.criterion_id = c.id where c.rubric_id = v_rubric_id;
  if observed_count < minimum_observed or observed_weight / total_weight < 0.75 or exists (
    select 1 from rush.rubric_criteria c join jsonb_array_elements(submitted_ratings) x on x->>'criterionId' = c.id
    where c.rubric_id = v_rubric_id and c.required and coalesce(x->'score', 'null'::jsonb) = 'null'::jsonb
  ) then raise exception 'required criteria or observation coverage missing' using errcode = '22023'; end if;

  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, rubric_id, status, version,
    evidence, submitted_at, created_at, updated_at, ratings
  )
  select 'evaluation', gen_random_uuid()::text, target_assignment_id, actor, v_rubric_id, 'SUBMITTED', 1,
    left(nullif(trim(submitted_evidence), ''), 4000), now(), now(), now(),
    jsonb_agg(jsonb_build_object(
      'id', gen_random_uuid()::text, 'criterionId', x->>'criterionId',
      'score', nullif(x->>'score', '')::integer, 'note', left(nullif(trim(x->>'note'), ''), 2000)
    ) order by x->>'criterionId')
  from jsonb_array_elements(submitted_ratings) x
  returning source_id into evaluation_id;
  update rush.evaluation_assignments set status = 'SUBMITTED' where id = target_assignment_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (actor, round_row.cycle_id, 'EVALUATION_SUBMITTED', 'Evaluation', evaluation_id);
  score := weighted_score;
  return next;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_evaluation"(text, jsonb, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_evaluation"(text, jsonb, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.submit_evaluation(text, jsonb, text) FROM authenticated;
