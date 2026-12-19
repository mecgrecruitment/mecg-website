CREATE OR REPLACE FUNCTION rush.event_is_restricted (
  p_aggregate_type text,
  p_event_type     text
)
  RETURNS boolean
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select p_aggregate_type in ('decision', 'offer', 'hash', 'ballot', 'hash_vote')
      or p_event_type ~ '^(decision|offer|hash)\.';
$function$;

GRANT EXECUTE ON FUNCTION "rush"."event_is_restricted"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."event_is_restricted"(text, text) FROM PUBLIC;
