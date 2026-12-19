CREATE OR REPLACE FUNCTION rush.submit_speed_dating_pair (
  target_pair_id    text,
  submitted_members jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  pair_row rush.speed_dating_pairs%rowtype;
  round_row rush.rounds%rowtype;
  criterion_row rush.rubric_criteria%rowtype;
  entry jsonb;
  assignment_id text;
  submitted_ids jsonb := '[]'::jsonb;
  submission record;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if jsonb_typeof(submitted_members) <> 'array'
     or jsonb_array_length(submitted_members) not between 1 and 3
     or (select count(distinct item->>'applicationId') from jsonb_array_elements(submitted_members) item)
        <> jsonb_array_length(submitted_members) then
    raise exception 'submit every applicant in the group' using errcode = '22023';
  end if;

  select * into pair_row from rush.speed_dating_pairs where id = target_pair_id for update;
  if pair_row.id is null then raise exception 'pair missing' using errcode = 'P0002'; end if;
  if jsonb_array_length(submitted_members) <> (
    select count(*) from rush.speed_dating_pair_members member where member.pair_id = target_pair_id
  ) then
    raise exception 'submit every applicant in the group' using errcode = '22023';
  end if;
  select * into round_row from rush.rounds where id = pair_row.round_id for update;
  if pair_row.status <> 'PUBLISHED'
     or round_row.status <> 'ACTIVE'
     or (round_row.closes_at is not null and round_row.closes_at < now()) then
    raise exception 'pair is not open for grading' using errcode = '55000';
  end if;
  if not exists (
    select 1 from rush.speed_dating_pair_claims claim
    where claim.pair_id = target_pair_id and claim.evaluator_id = actor and claim.submitted_at is null
  ) then raise exception 'claim the pair before submitting' using errcode = '55000'; end if;
  if not exists (
    select 1
    from rush.rubrics rubric
    join rush.round_calibration_acknowledgements acknowledgement
      on acknowledgement.round_id = pair_row.round_id
     and acknowledgement.rubric_id = rubric.id
     and acknowledgement.evaluator_id = actor
    where rubric.id = (select id from rush.rubrics where round_id = pair_row.round_id order by version desc limit 1)
  ) then raise exception 'calibration required' using errcode = '55000'; end if;
  if exists (
    select 1 from rush.speed_dating_pair_members member
    join rush.conflict_declarations conflict
      on conflict.application_id = member.application_id and conflict.declarer_id = actor
    where member.pair_id = target_pair_id
  ) then raise exception 'conflict declared' using errcode = '42501'; end if;

  select criterion.* into criterion_row
  from rush.rubrics rubric
  join rush.rubric_criteria criterion on criterion.rubric_id = rubric.id
  where rubric.round_id = pair_row.round_id
    and rubric.id = (select id from rush.rubrics where round_id = pair_row.round_id order by version desc limit 1)
  order by criterion.position
  limit 1;
  if criterion_row.id is null
     or criterion_row.weight <> 100
     or not criterion_row.required
     or (select count(*) from rush.rubric_criteria where rubric_id = criterion_row.rubric_id) <> 1 then
    raise exception 'Speed Dating needs one required 100 percent criterion' using errcode = '55000';
  end if;

  if exists (
    select 1 from jsonb_array_elements(submitted_members) item
    where jsonb_typeof(item) <> 'object'
       or not exists (
         select 1 from rush.speed_dating_pair_members member
         where member.pair_id = target_pair_id and member.application_id = item->>'applicationId'
       )
       or coalesce(item->>'score', '') !~ '^[1-5]$'
       or char_length(coalesce(item->>'note', '')) > 2000
       or ((item->>'score') in ('1', '2', '5') and trim(coalesce(item->>'note', '')) = '')
  ) then raise exception 'invalid pair ratings' using errcode = '22023'; end if;

  for entry in select value from jsonb_array_elements(submitted_members)
  loop
    select assignment.id into assignment_id
    from rush.evaluation_assignments assignment
    where assignment.round_id = pair_row.round_id
      and assignment.application_id = entry->>'applicationId'
      and assignment.evaluator_id = actor
    for update;
    if assignment_id is null then raise exception 'pair assignment missing' using errcode = '55000'; end if;

    select * into submission from rush.submit_evaluation(
      assignment_id,
      jsonb_build_array(jsonb_build_object(
        'criterionId', criterion_row.id,
        'score', (entry->>'score')::integer,
        'note', coalesce(entry->>'note', '')
      )),
      null
    );
    submitted_ids := submitted_ids || jsonb_build_array(submission.evaluation_id);
  end loop;

  update rush.speed_dating_pair_claims
  set submitted_at = now()
  where pair_id = target_pair_id and evaluator_id = actor;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, round_row.cycle_id, 'SPEED_DATING_PAIR_SUBMITTED', 'SpeedDatingPair', target_pair_id,
          jsonb_build_object('evaluationIds', submitted_ids));

  return jsonb_build_object('pairId', target_pair_id, 'submitted', true, 'evaluationIds', submitted_ids);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_speed_dating_pair"(text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_speed_dating_pair"(text, jsonb) FROM PUBLIC;
