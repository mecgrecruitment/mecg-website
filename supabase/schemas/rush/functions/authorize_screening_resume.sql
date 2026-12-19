CREATE OR REPLACE FUNCTION rush.authorize_screening_resume (
  target_assignment_id text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  authorized record;
begin
  select * into authorized from rush.resolve_document_read('SCREENING_RESUME', target_assignment_id);
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (rush.actor_id(), authorized.cycle_id, 'SCREENING_RESUME_VIEWED', 'ScreeningAssignment', target_assignment_id);
  return authorized.object_path;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."authorize_screening_resume"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."authorize_screening_resume"(text) FROM PUBLIC;
