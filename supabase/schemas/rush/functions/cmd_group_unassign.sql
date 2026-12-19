CREATE OR REPLACE FUNCTION rush.cmd_group_unassign (
  p_command_id     uuid,
  p_cycle_id       text,
  p_group_id       text,
  p_application_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'group.unassign', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_group_id, p_application_id)));
  v_cycle text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'group', p_group_id, p_cycle_id);
  perform rush.unassign_case_group(p_group_id, p_application_id);
  perform rush.kernel_emit(p_command_id, 'group.unassign', 'group', p_group_id, 'group.member_unassigned',
    jsonb_build_object('applicationId', p_application_id), v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_group_unassign"(uuid, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_group_unassign"(uuid, text, text, text) FROM PUBLIC;
