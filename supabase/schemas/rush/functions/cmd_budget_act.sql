CREATE OR REPLACE FUNCTION rush.cmd_budget_act (
  p_command_id        uuid,
  p_expected_revision integer,
  p_request_id        uuid,
  p_action            text,
  p_payload           jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'budget.act', rush.kernel_input_hash(jsonb_build_array(p_expected_revision, p_request_id, p_action, p_payload)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_result := rush.budget_apply_act(p_command_id, 'budget.act', p_request_id, p_expected_revision, p_action, p_payload);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_budget_act"(uuid, integer, uuid, text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_budget_act"(uuid, integer, uuid, text, jsonb) FROM PUBLIC;
