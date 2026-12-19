CREATE OR REPLACE FUNCTION rush.screening_assignment_detail (
  target_assignment_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  result jsonb;
begin
  select jsonb_build_object(
    'assignmentId', a.id,
    'candidateCode', p.candidate_code,
    'status', a.status,
    'content', p.content,
    'hasResume', exists (
      select 1
      from rush.applications app
      join rush.application_documents d on d.application_id = app.id and d.object_path = app.resume_storage_path and d.status = 'ATTACHED'
      where app.id = p.application_id
    ),
    'criteria', (
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'key', c.key,
        'name', c.name,
        'description', c.description,
        'weight', c.weight,
        'required', c.required
      ) order by c.position)
      from rush.rubric_criteria c where c.rubric_id = b.rubric_id
    ),
    'progress', jsonb_build_object(
      'completed', (select count(*) from rush.screening_assignments own where own.reviewer_id = actor and own.status in ('SUBMITTED', 'LOCKED') and own.packet_id in (select packet.id from rush.screening_packets packet where packet.batch_id = b.id)),
      'total', (select count(*) from rush.screening_assignments own where own.reviewer_id = actor and own.status <> 'RECUSED' and own.packet_id in (select packet.id from rush.screening_packets packet where packet.batch_id = b.id)),
      'deadline', r.closes_at,
      'publishedAt', b.published_at
    )
  ) into result
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  join rush.rubrics rubric on rubric.id = b.rubric_id
  join rush.rounds r on r.id = rubric.round_id
  join rush.screening_reviewers sr on sr.batch_id = b.id and sr.reviewer_id = a.reviewer_id and sr.active
  where a.id = target_assignment_id
    and a.reviewer_id = actor
    and b.status = 'PUBLISHED'
    and a.status = 'ASSIGNED'
    and rush.is_eligible_screening_reviewer(b.cycle_id, actor);
  if result is null then raise exception 'assignment not found' using errcode = 'P0002'; end if;
  return result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."screening_assignment_detail"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."screening_assignment_detail"(text) FROM PUBLIC;
