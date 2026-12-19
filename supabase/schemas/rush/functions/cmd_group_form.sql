CREATE OR REPLACE FUNCTION rush.cmd_group_form (
  p_command_id uuid,
  p_cycle_id   text,
  p_group_size integer
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'group.form', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_group_size)));
  v_cycle text;
  v_count integer;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'cycle', p_cycle_id, p_cycle_id);
  v_count := rush.form_case_groups(v_cycle, p_group_size);
  perform rush.kernel_emit(p_command_id, 'group.form', 'cycle', v_cycle, 'group.formed',
    jsonb_build_object('groupSize', p_group_size, 'groups', v_count), v_cycle);
  v_result := jsonb_build_object('id', v_count);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_group_form"(uuid, text, integer) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_group_form"(uuid, text, integer) FROM PUBLIC;
