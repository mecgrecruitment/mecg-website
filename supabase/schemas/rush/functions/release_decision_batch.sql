CREATE OR REPLACE FUNCTION rush.release_decision_batch (
  target_cycle_id    text,
  expected_decisions jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  return rush.decision_apply_release_batch(null, null, target_cycle_id, expected_decisions);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."release_decision_batch"(text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."release_decision_batch"(text, jsonb) FROM PUBLIC;
