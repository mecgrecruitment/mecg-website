CREATE OR REPLACE FUNCTION rush.cmd_application_advance_speed_dating (
  p_command_id      uuid,
  p_cycle_id        text,
  p_application_ids text[]
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'application.advance_speed_dating', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_application_ids)));
  v_cycle text;
  v_receipt jsonb;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'cycle', p_cycle_id, p_cycle_id);
  if (select count(*) from rush.applications a where a.id = any (p_application_ids) and a.cycle_id = v_cycle)
     <> coalesce(array_length(p_application_ids, 1), 0) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_receipt := rush.advance_to_speed_dating(v_cycle, p_application_ids);
  perform rush.kernel_emit(p_command_id, 'application.advance_speed_dating', 'cycle', v_cycle, 'application.advanced_speed_dating',
    jsonb_build_object('applications', coalesce(array_length(p_application_ids, 1), 0)), v_cycle);
  v_result := jsonb_build_object('id', v_receipt);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_application_advance_speed_dating"(uuid, text, text[]) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_application_advance_speed_dating"(uuid, text, text[]) FROM PUBLIC;
