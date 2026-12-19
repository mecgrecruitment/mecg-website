CREATE OR REPLACE FUNCTION rush.board_can_view_resume (
  target_path text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (select 1 from rush.resolve_document_read('STAFF_RESUME_STORAGE', target_path));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."board_can_view_resume"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."board_can_view_resume"(text) FROM PUBLIC;
