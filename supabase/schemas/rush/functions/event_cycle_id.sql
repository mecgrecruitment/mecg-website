CREATE OR REPLACE FUNCTION rush.event_cycle_id (
  target_event_id text
)
  RETURNS text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select cycle_id from rush.events where id = target_event_id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."event_cycle_id"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."event_cycle_id"(text) FROM PUBLIC;
