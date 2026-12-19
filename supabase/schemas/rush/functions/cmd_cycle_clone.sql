CREATE OR REPLACE FUNCTION rush.cmd_cycle_clone (
  p_command_id uuid,
  p_cycle_id   text,
  p_name       text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'cycle.clone', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_name)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_MEMBERSHIPS', 'cycle', p_cycle_id, p_cycle_id);
  v_id := rush.clone_cycle(v_cycle, p_name);
  perform rush.kernel_emit(p_command_id, 'cycle.clone', 'cycle', coalesce(v_id, ''), 'cycle.cloned',
    jsonb_build_object('sourceCycleId', v_cycle), v_id);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_cycle_clone"(uuid, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_cycle_clone"(uuid, text, text) FROM PUBLIC;
