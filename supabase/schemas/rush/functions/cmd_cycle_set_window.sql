CREATE OR REPLACE FUNCTION rush.cmd_cycle_set_window (
  p_command_id uuid,
  p_cycle_id   text,
  p_opens_at   timestamp with time zone,
  p_closes_at  timestamp with time zone
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'cycle.set_window', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_opens_at, p_closes_at)));
  v_cycle text;
  v_receipt jsonb;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  v_receipt := rush.set_cycle_application_window(v_cycle, p_opens_at, p_closes_at);
  perform rush.kernel_emit(p_command_id, 'cycle.set_window', 'cycle', v_cycle, 'cycle.window_set',
    jsonb_build_object('opensAt', p_opens_at, 'closesAt', p_closes_at), v_cycle);
  v_result := jsonb_build_object('id', v_receipt);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_cycle_set_window"(uuid, text, timestamp WITH time zone, timestamp WITH time zone) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_cycle_set_window"(uuid, text, timestamp WITH time zone, timestamp WITH time zone) FROM PUBLIC;
