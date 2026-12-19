CREATE OR REPLACE FUNCTION rush.authorize_resume_access (
  target_application_id text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  authorized record;
begin
  select * into authorized from rush.resolve_document_read('STAFF_RESUME', target_application_id);
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (rush.actor_id(), authorized.cycle_id, 'RESUME_VIEWED', 'Application', target_application_id);
  return authorized.object_path;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."authorize_resume_access"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."authorize_resume_access"(text) FROM PUBLIC;
