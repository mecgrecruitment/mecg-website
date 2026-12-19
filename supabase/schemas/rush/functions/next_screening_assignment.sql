CREATE OR REPLACE FUNCTION rush.next_screening_assignment (
  target_assignment_id text
)
  RETURNS text
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_batch_id text;
  next_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select p.batch_id into target_batch_id
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  where a.id = target_assignment_id and a.reviewer_id = actor;
  if target_batch_id is null then raise exception 'assignment not found' using errcode = 'P0002'; end if;
  select a.id into next_id
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  where p.batch_id = target_batch_id
    and a.reviewer_id = actor
    and a.status = 'ASSIGNED'
    and b.status = 'PUBLISHED'
    and rush.is_eligible_screening_reviewer(b.cycle_id, actor)
  order by p.candidate_code
  limit 1;
  return next_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."next_screening_assignment"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."next_screening_assignment"(text) FROM PUBLIC;
