CREATE OR REPLACE FUNCTION rush.cmd_hash_apply_stage (
  p_command_id     uuid,
  p_cycle_id       text,
  p_stage          text,
  p_application_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'hash.apply_stage', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_stage, p_application_id)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  if p_application_id is null then
    v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
    v_result := jsonb_build_object('id', rush.apply_stage_hash_results(v_cycle, p_stage));
    perform rush.kernel_emit(p_command_id, 'hash.apply_stage', 'cycle', v_cycle, 'hash.stage_results_applied',
      jsonb_build_object('stage', p_stage, 'applied', v_result->'id'), v_cycle);
  else
    v_cycle := rush.router_require('MANAGE_CYCLE', 'application', p_application_id, p_cycle_id);
    v_result := jsonb_build_object('id', rush.apply_stage_hash_result(p_application_id, v_cycle, p_stage));
    perform rush.kernel_emit(p_command_id, 'hash.apply_stage', 'application', p_application_id, 'hash.stage_result_applied',
      jsonb_build_object('stage', p_stage), v_cycle);
  end if;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_hash_apply_stage"(uuid, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_hash_apply_stage"(uuid, text, text, text) FROM PUBLIC;
