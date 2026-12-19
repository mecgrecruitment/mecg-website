CREATE OR REPLACE FUNCTION rush.release_ready_decisions (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare snapshot jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('decisionId',x->>'decisionId','outcome',x->>'outcome','reasonCode',x->'reasonCode')),'[]'::jsonb)
    into snapshot from jsonb_array_elements(rush.decision_release_preflight(target_cycle_id)->'items') x;
  return rush.release_decision_batch(target_cycle_id,snapshot);
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."release_ready_decisions"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."release_ready_decisions"(text) FROM PUBLIC;
