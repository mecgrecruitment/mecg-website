CREATE OR REPLACE FUNCTION rush.cmd_hash_ballot (
  p_command_id     uuid,
  p_operation      text,
  p_cycle_id       text,
  p_application_id text,
  p_stage          text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_command text := 'hash.' || coalesce(p_operation, '') || '_ballot';
  v_replay jsonb;
  v_cycle text;
  v_data jsonb;
  v_result jsonb;
begin
  if p_operation is null or p_operation not in ('open', 'seal', 'reveal') then
    raise exception 'unknown ballot action' using errcode = '22023';
  end if;
  v_replay := rush.kernel_begin(p_command_id, v_command, rush.kernel_input_hash(jsonb_build_array(p_operation, p_cycle_id, p_application_id, p_stage)));
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('MANAGE_CYCLE', 'application', p_application_id, p_cycle_id,
    case when p_stage = 'FINAL' then 'DECIDE' else null end);
  if p_operation = 'open' then
    v_result := jsonb_build_object('id', rush.open_hash_ballot(v_cycle, p_application_id, p_stage));
  elsif p_operation = 'seal' then
    v_data := rush.seal_hash_ballot(v_cycle, p_application_id, p_stage);
    v_result := jsonb_build_object('tally', v_data);
  else
    v_data := rush.reveal_hash_ballot(v_cycle, p_application_id, p_stage);
    v_result := jsonb_build_object('tally', v_data);
  end if;
  perform rush.kernel_emit(p_command_id, v_command, 'application', p_application_id, 'hash.ballot_' || p_operation,
    jsonb_build_object('stage', p_stage), v_cycle);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_hash_ballot"(uuid, text, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_hash_ballot"(uuid, text, text, text, text) FROM PUBLIC;
