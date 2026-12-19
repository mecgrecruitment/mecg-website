CREATE OR REPLACE FUNCTION rush.decision_release_preflight (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select rush.decision_release_readiness(target_cycle_id, null);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_release_preflight"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_release_preflight"(text) FROM PUBLIC;
