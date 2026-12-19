CREATE OR REPLACE FUNCTION rush.cmd_membership_grant (
  p_command_id uuid,
  p_cycle_id   text,
  p_user_id    uuid,
  p_role       text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'membership.grant', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_user_id, p_role)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_MEMBERSHIPS', 'cycle', p_cycle_id, p_cycle_id);
  v_id := rush.grant_membership(p_user_id, v_cycle, p_role::rush.member_role);
  perform rush.kernel_emit(p_command_id, 'membership.grant', 'membership', coalesce(v_id, ''), 'membership.granted',
    jsonb_build_object('userId', p_user_id, 'role', p_role), v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_membership_grant"(uuid, text, uuid, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_membership_grant"(uuid, text, uuid, text) FROM PUBLIC;
