CREATE OR REPLACE FUNCTION rush.cmd_assignment_unassign (
  p_command_id    uuid,
  p_cycle_id      text,
  p_assignment_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'assignment.unassign', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_assignment_id)));
  v_cycle text;
  v_done boolean;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'assignment', p_assignment_id, p_cycle_id);
  v_done := rush.unassign_evaluator(p_assignment_id);
  perform rush.kernel_emit(p_command_id, 'assignment.unassign', 'assignment', p_assignment_id, 'assignment.unassigned', '{}'::jsonb, v_cycle);
  v_result := jsonb_build_object('id', v_done);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_assignment_unassign"(uuid, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_assignment_unassign"(uuid, text, text) FROM PUBLIC;
