CREATE OR REPLACE FUNCTION rush.screening_reviewer_context (
  target_cycle_id text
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
  if actor is null or not rush.is_eligible_screening_reviewer(target_cycle_id, actor) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'completed', count(*) filter (where a.status in ('SUBMITTED', 'LOCKED')),
    'total', count(*) filter (where a.status <> 'RECUSED'),
    'deadline', max(r.closes_at),
    'publishedAt', max(b.published_at)
  ) into result
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  join rush.rubrics rubric on rubric.id = b.rubric_id
  join rush.rounds r on r.id = rubric.round_id
  join rush.screening_reviewers sr on sr.batch_id = b.id and sr.reviewer_id = actor and sr.active
  where b.cycle_id = target_cycle_id and b.status = 'PUBLISHED' and a.reviewer_id = actor;
  return coalesce(result, jsonb_build_object('completed', 0, 'total', 0, 'deadline', null, 'publishedAt', null));
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."screening_reviewer_context"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."screening_reviewer_context"(text) FROM PUBLIC;
