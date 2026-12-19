CREATE OR REPLACE FUNCTION rush.cmd_hash_set_stage (
  p_command_id uuid,
  p_cycle_id   text,
  p_stage      text,
  p_quorum     integer
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'hash.set_stage', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_stage, p_quorum)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  -- Only an explicit null stage closes voting; a start request always names both.
  if p_stage is null then
    perform rush.close_hash_stage(v_cycle);
    perform rush.kernel_emit(p_command_id, 'hash.set_stage', 'cycle', v_cycle, 'hash.stage_closed', '{}'::jsonb, v_cycle);
  else
    perform rush.open_hash_stage(v_cycle, p_stage, p_quorum);
    perform rush.kernel_emit(p_command_id, 'hash.set_stage', 'cycle', v_cycle, 'hash.stage_opened',
      jsonb_build_object('stage', p_stage, 'quorum', p_quorum), v_cycle);
  end if;
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_hash_set_stage"(uuid, text, text, integer) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_hash_set_stage"(uuid, text, text, integer) FROM PUBLIC;
