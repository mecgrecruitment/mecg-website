CREATE OR REPLACE FUNCTION rush.list_take_home_review_files (
  target_assignment_id text
)
  RETURNS TABLE (
    document_id text,
    file_name   text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select d.id, d.file_name from rush.take_home_review_files(target_assignment_id) d;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."list_take_home_review_files"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."list_take_home_review_files"(text) FROM PUBLIC;
