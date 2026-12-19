CREATE OR REPLACE FUNCTION rush.cmd_application_set_status (
  p_command_id     uuid,
  p_cycle_id       text,
  p_application_id text,
  p_status         text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'application.set_status', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_application_id, p_status)));
  v_cycle text;
  v_from text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'application', p_application_id, p_cycle_id);
  -- Decision and withdrawal outcomes are a Board/Owner matter, not the committee's.
  if p_status in ('OFFERED', 'WAITLISTED', 'REJECTED', 'WITHDRAWN') and not rush.authz_has('MANAGE_CYCLE', v_cycle) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select a.status::text into v_from from rush.applications a where a.id = p_application_id;
  perform rush.set_application_status(p_application_id, p_status::rush.application_status);
  perform rush.kernel_emit(p_command_id, 'application.set_status', 'application', p_application_id, 'application.status_set',
    jsonb_build_object('from', v_from, 'to', p_status), v_cycle);
  v_result := '{}'::jsonb;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_application_set_status"(uuid, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_application_set_status"(uuid, text, text, text) FROM PUBLIC;
