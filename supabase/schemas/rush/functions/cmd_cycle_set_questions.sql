CREATE OR REPLACE FUNCTION rush.cmd_cycle_set_questions (
  p_command_id uuid,
  p_cycle_id   text,
  p_questions  jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'cycle.set_questions', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_questions)));
  v_cycle text;
  v_count integer;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  v_count := rush.set_application_questions(v_cycle, p_questions);
  perform rush.kernel_emit(p_command_id, 'cycle.set_questions', 'cycle', v_cycle, 'cycle.questions_set',
    jsonb_build_object('questions', v_count), v_cycle);
  v_result := jsonb_build_object('id', v_count);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_cycle_set_questions"(uuid, text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_cycle_set_questions"(uuid, text, jsonb) FROM PUBLIC;
