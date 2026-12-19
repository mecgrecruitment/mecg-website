CREATE OR REPLACE FUNCTION rush.cmd_assignment_reassign (
  p_command_id    uuid,
  p_cycle_id      text,
  p_assignment_id text,
  p_evaluator_id  uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'assignment.reassign', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_assignment_id, p_evaluator_id)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'assignment', p_assignment_id, p_cycle_id);
  v_id := rush.reassign_evaluator(p_assignment_id, p_evaluator_id);
  perform rush.kernel_emit(p_command_id, 'assignment.reassign', 'assignment', p_assignment_id, 'assignment.reassigned',
    jsonb_build_object('evaluatorId', p_evaluator_id), v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_assignment_reassign"(uuid, text, text, uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_assignment_reassign"(uuid, text, text, uuid) FROM PUBLIC;
