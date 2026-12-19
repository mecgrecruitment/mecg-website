CREATE OR REPLACE FUNCTION rush.save_evaluation_draft (
  target_assignment_id text,
  submitted_ratings    jsonb,
  submitted_evidence   text  DEFAULT NULL::text
)
  RETURNS timestamp WITH time zone
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  assignment_row rush.evaluation_assignments%rowtype;
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  expected_count integer;
  saved_at timestamptz;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if jsonb_typeof(submitted_ratings) <> 'array'
     or jsonb_array_length(submitted_ratings) = 0
     or jsonb_array_length(submitted_ratings) > 50
     or octet_length(submitted_ratings::text) > 65536
     or char_length(coalesce(submitted_evidence, '')) > 4000 then
    raise exception 'invalid draft' using errcode = '22023';
  end if;

  select * into assignment_row
  from rush.evaluation_assignments
  where id = target_assignment_id
  for update;
  if assignment_row.id is null or assignment_row.evaluator_id <> actor then
    raise exception 'assignment not found' using errcode = 'P0002';
  end if;

  select * into round_row from rush.rounds where id = assignment_row.round_id;
  if assignment_row.status not in ('ASSIGNED', 'IN_PROGRESS')
     or round_row.status <> 'ACTIVE'
     or (round_row.closes_at is not null and round_row.closes_at < now()) then
    raise exception 'assignment closed' using errcode = '55000';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[]) then
    raise exception 'role revoked' using errcode = '42501';
  end if;
  if exists (
    select 1 from rush.conflict_declarations
    where application_id = assignment_row.application_id and declarer_id = actor
  ) then raise exception 'conflict declared' using errcode = '42501'; end if;

  select r.id into active_rubric_id
  from rush.rubrics r
  where r.round_id = assignment_row.round_id
  order by r.version desc
  limit 1;
  if active_rubric_id is null then raise exception 'rubric missing' using errcode = '55000'; end if;

  select count(*) into expected_count
  from rush.rubric_criteria c
  where c.rubric_id = active_rubric_id;

  if jsonb_array_length(submitted_ratings) <> expected_count
     or (select count(distinct x->>'criterionId') from jsonb_array_elements(submitted_ratings) x) <> expected_count
     or exists (
       select 1
       from jsonb_array_elements(submitted_ratings) x
       where jsonb_typeof(x) <> 'object'
          or not (x ? 'criterionId' and x ? 'score' and x ? 'note')
          or jsonb_typeof(x->'criterionId') <> 'string'
          or jsonb_typeof(x->'score') <> 'string'
          or jsonb_typeof(x->'note') <> 'string'
          or x->>'score' not in ('', '1', '2', '3', '4', '5', 'NO')
          or char_length(x->>'note') > 2000
          or not exists (
            select 1 from rush.rubric_criteria c
            where c.rubric_id = active_rubric_id and c.id = x->>'criterionId'
          )
     ) then raise exception 'invalid draft ratings' using errcode = '22023'; end if;

  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, rubric_id, status,
    ratings, evidence, created_at, updated_at, revision
  ) values (
    'evaluation_draft', target_assignment_id, target_assignment_id, actor, active_rubric_id, 'DRAFT',
    submitted_ratings, nullif(submitted_evidence, ''), now(), now(), gen_random_uuid()
  )
  on conflict (source, source_id) do update
    set reviewer_id = excluded.reviewer_id,
        rubric_id = excluded.rubric_id,
        ratings = excluded.ratings,
        evidence = excluded.evidence,
        updated_at = excluded.updated_at
  returning updated_at into saved_at;

  return saved_at;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."save_evaluation_draft"(text, jsonb, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_evaluation_draft"(text, jsonb, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.save_evaluation_draft(text, jsonb, text) FROM authenticated;
