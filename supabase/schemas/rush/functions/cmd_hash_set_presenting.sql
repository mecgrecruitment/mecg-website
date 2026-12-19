CREATE OR REPLACE FUNCTION rush.cmd_hash_set_presenting (
  p_command_id     uuid,
  p_cycle_id       text,
  p_application_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'hash.set_presenting', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_application_id)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  if p_application_id is null then
    v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  else
    v_cycle := rush.router_require('MANAGE_CYCLE', 'application', p_application_id, p_cycle_id);
  end if;
  perform rush.set_hash_presenting(v_cycle, p_application_id);
  perform rush.kernel_emit(p_command_id, 'hash.set_presenting', 'cycle', v_cycle, 'hash.presenting_set',
    case when p_application_id is null then '{}'::jsonb else jsonb_build_object('applicationId', p_application_id) end, v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_hash_set_presenting"(uuid, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_hash_set_presenting"(uuid, text, text) FROM PUBLIC;
