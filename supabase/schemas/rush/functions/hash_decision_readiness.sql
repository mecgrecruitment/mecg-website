CREATE OR REPLACE FUNCTION rush.hash_decision_readiness (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select coalesce(jsonb_object_agg(a.id, rush.is_decision_ready(a.id)), '{}'::jsonb)
  from rush.applications a
  where a.cycle_id = target_cycle_id and a.status not in ('DRAFT', 'WITHDRAWN');
$function$;

GRANT EXECUTE ON FUNCTION "rush"."hash_decision_readiness"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."hash_decision_readiness"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.hash_decision_readiness(text) FROM authenticated;
