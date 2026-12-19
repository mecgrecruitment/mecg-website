CREATE OR REPLACE FUNCTION rush.can_read_resume_storage (
  target_path text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (select 1 from rush.resolve_document_read('RESUME_STORAGE', target_path));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."can_read_resume_storage"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."can_read_resume_storage"(text) FROM PUBLIC;
