CREATE OR REPLACE FUNCTION rush.cmd_decision_release_batch (
  p_command_id uuid,
  p_cycle_id   text,
  p_items      jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'decision.release_batch', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_items)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  perform rush.authz_require('RELEASE', 'cycle', p_cycle_id);
  v_result := rush.decision_apply_release_batch(p_command_id, 'decision.release_batch', p_cycle_id, p_items);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_decision_release_batch"(uuid, text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_decision_release_batch"(uuid, text, jsonb) FROM PUBLIC;
