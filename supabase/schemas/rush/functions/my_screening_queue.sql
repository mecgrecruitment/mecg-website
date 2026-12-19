CREATE OR REPLACE FUNCTION rush.my_screening_queue (
  target_cycle_id text
)
  RETURNS TABLE (
    assignment_id     text,
    candidate_code    text,
    assignment_status text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select a.id, enrollment.candidate_code, a.status
  from rush.screening_assignments a
  join rush.stage_enrollments enrollment on enrollment.source = 'screening_packet' and enrollment.source_id = a.packet_id
  join rush.screening_reviewers sr on sr.batch_id = enrollment.screening_batch_id and sr.reviewer_id = a.reviewer_id and sr.active
  where enrollment.cycle_id = target_cycle_id
    and enrollment.screening_batch_status = 'PUBLISHED'
    and a.reviewer_id = rush.actor_id()
    and rush.is_eligible_screening_reviewer(enrollment.cycle_id, rush.actor_id())
  order by enrollment.candidate_code;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_screening_queue"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_screening_queue"(text) FROM PUBLIC;
