CREATE OR REPLACE FUNCTION rush.cmd_event_set_grading (
  p_command_id uuid,
  p_cycle_id   text,
  p_event_id   text,
  p_enabled    boolean
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'event.set_grading', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_event_id, p_enabled)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'event', p_event_id, p_cycle_id);
  perform rush.set_event_grading(p_event_id, p_enabled);
  perform rush.kernel_emit(p_command_id, 'event.set_grading', 'event', p_event_id, 'event.grading_set',
    jsonb_build_object('enabled', p_enabled), v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_event_set_grading"(uuid, text, text, boolean) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_event_set_grading"(uuid, text, text, boolean) FROM PUBLIC;
