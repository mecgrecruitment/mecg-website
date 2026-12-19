CREATE OR REPLACE FUNCTION rush.resume_cleanup_due (
  p_created_at timestamp with time zone
)
  RETURNS timestamp WITH time zone
  LANGUAGE sql
  STABLE
  STRICT
  SET search_path TO ''
  AS $function$
  select p_created_at + interval '4 hours';
$function$;

GRANT EXECUTE ON FUNCTION "rush"."resume_cleanup_due"(timestamp WITH time zone) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."resume_cleanup_due"(timestamp WITH time zone) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.resume_cleanup_due(timestamp with time zone) FROM authenticated;

REVOKE ALL ON FUNCTION rush.resume_cleanup_due(timestamp with time zone) FROM service_role;
