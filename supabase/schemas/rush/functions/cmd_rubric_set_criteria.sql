CREATE OR REPLACE FUNCTION rush.cmd_rubric_set_criteria (
  p_command_id uuid,
  p_cycle_id   text,
  p_round_id   text,
  p_criteria   jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'rubric.set_criteria', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_round_id, p_criteria)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'round', p_round_id, p_cycle_id);
  v_id := rush.set_rubric_criteria(p_round_id, p_criteria);
  perform rush.kernel_emit(p_command_id, 'rubric.set_criteria', 'round', p_round_id, 'rubric.criteria_set',
    jsonb_build_object('rubricId', v_id), v_cycle);
  v_result := jsonb_build_object('id', v_id, 'roundId', p_round_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_rubric_set_criteria"(uuid, text, text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_rubric_set_criteria"(uuid, text, text, jsonb) FROM PUBLIC;
