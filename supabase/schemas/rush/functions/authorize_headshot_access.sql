CREATE OR REPLACE FUNCTION rush.authorize_headshot_access (
  target_application_id text
)
  RETURNS text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select d.object_path from rush.resolve_document_read('STAFF_HEADSHOT', target_application_id) d;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."authorize_headshot_access"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."authorize_headshot_access"(text) FROM PUBLIC;
