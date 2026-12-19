CREATE OR REPLACE FUNCTION rush.job_error_category (
  p_error text
)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select coalesce(substring(p_error from '^[A-Z][A-Z0-9_]{1,59}'), 'UNKNOWN');
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_error_category"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_error_category"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_error_category(text) FROM authenticated;
