CREATE OR REPLACE FUNCTION rush.save_screening_review_draft (
  target_assignment_id text,
  draft_ratings        jsonb,
  draft_evidence       text,
  draft_recommendation text
)
  RETURNS timestamp WITH time zone
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_rubric_id text;
  target_cycle_id text;
  expected integer;
  saved_at timestamptz;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if draft_ratings is null
     or jsonb_typeof(draft_ratings) <> 'array'
     or jsonb_array_length(draft_ratings) = 0
     or jsonb_array_length(draft_ratings) > 50
     or octet_length(draft_ratings::text) > 65536
     or char_length(coalesce(draft_evidence, '')) > 6000
     or coalesce(draft_recommendation, '') not in ('', 'ADVANCE', 'HOLD', 'DECLINE') then
    raise exception 'invalid screening draft' using errcode = '22023';
  end if;

  select b.rubric_id, b.cycle_id into target_rubric_id, target_cycle_id
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  join rush.screening_reviewers sr on sr.batch_id = b.id and sr.reviewer_id = actor and sr.active
  where a.id = target_assignment_id
    and a.reviewer_id = actor
    and a.status = 'ASSIGNED'
    and b.status = 'PUBLISHED'
  for update of a;
  if target_rubric_id is null or not rush.is_eligible_screening_reviewer(target_cycle_id, actor) then
    raise exception 'assignment not found' using errcode = 'P0002';
  end if;

  select count(*) into expected from rush.rubric_criteria c where c.rubric_id = target_rubric_id;
  if jsonb_array_length(draft_ratings) <> expected
     or (select count(distinct x->>'criterionId') from jsonb_array_elements(draft_ratings) x) <> expected
     or exists (
       select 1 from jsonb_array_elements(draft_ratings) x
       where jsonb_typeof(x) <> 'object'
          or not (x ? 'criterionId' and x ? 'score' and x ? 'note')
          or jsonb_typeof(x->'criterionId') <> 'string'
          or jsonb_typeof(x->'score') <> 'string'
          or jsonb_typeof(x->'note') <> 'string'
          or x->>'score' not in ('', '1', '2', '3', '4', '5')
          or char_length(x->>'note') > 2000
          or not exists (
            select 1 from rush.rubric_criteria c
            where c.rubric_id = target_rubric_id and c.id = x->>'criterionId'
          )
     ) then raise exception 'invalid screening draft ratings' using errcode = '22023'; end if;

  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, rubric_id, status,
    ratings, evidence, recommendation, created_at, updated_at, revision
  ) values (
    'screening_draft', target_assignment_id, target_assignment_id, actor, target_rubric_id, 'DRAFT',
    draft_ratings, coalesce(draft_evidence, ''), coalesce(draft_recommendation, ''), now(), now(), gen_random_uuid()
  )
  on conflict (source, source_id) do update
    set reviewer_id = excluded.reviewer_id,
        rubric_id = excluded.rubric_id,
        ratings = excluded.ratings,
        evidence = excluded.evidence,
        recommendation = excluded.recommendation,
        updated_at = excluded.updated_at
  returning updated_at into saved_at;
  return saved_at;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."save_screening_review_draft"(text, jsonb, text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_screening_review_draft"(text, jsonb, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.save_screening_review_draft(text, jsonb, text, text) FROM authenticated;
