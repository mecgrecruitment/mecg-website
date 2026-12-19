CREATE OR REPLACE FUNCTION rush.event_application_id (
  p_aggregate_type text,
  p_aggregate_id   text,
  p_data           jsonb
)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select case when p_aggregate_type = 'application' then p_aggregate_id else p_data ->> 'applicationId' end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."event_application_id"(text, text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."event_application_id"(text, text, jsonb) FROM PUBLIC;
