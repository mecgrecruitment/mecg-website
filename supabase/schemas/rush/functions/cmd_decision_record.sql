CREATE OR REPLACE FUNCTION rush.cmd_decision_record (
  p_command_id     uuid,
  p_application_id text,
  p_outcome        text,
  p_reason         text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'decision.record', rush.kernel_input_hash(jsonb_build_array(p_application_id, p_outcome, p_reason)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  perform rush.authz_require('DECIDE', 'application', p_application_id);
  v_result := rush.decision_apply_record(p_command_id, 'decision.record', p_application_id, p_outcome, p_reason, true);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_decision_record"(uuid, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_decision_record"(uuid, text, text, text) FROM PUBLIC;
