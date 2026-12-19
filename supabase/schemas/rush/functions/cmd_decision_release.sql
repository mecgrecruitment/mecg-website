CREATE OR REPLACE FUNCTION rush.cmd_decision_release (
  p_command_id      uuid,
  p_decision_id     text,
  p_expected_status text DEFAULT 'LOCKED'::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'decision.release', rush.kernel_input_hash(jsonb_build_array(p_decision_id, p_expected_status)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  perform rush.authz_require('RELEASE', 'decision', p_decision_id);
  v_result := rush.decision_apply_release(p_command_id, 'decision.release', p_decision_id, coalesce(p_expected_status, 'LOCKED'));
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_decision_release"(uuid, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_decision_release"(uuid, text, text) FROM PUBLIC;
