CREATE OR REPLACE FUNCTION rush.job_error_summary (
  p_error text
)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select left(regexp_replace(regexp_replace(coalesce(p_error, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+', '[email]', 'g'), '\s+', ' ', 'g'), 200);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_error_summary"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_error_summary"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_error_summary(text) FROM authenticated;
