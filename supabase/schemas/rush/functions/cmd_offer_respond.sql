CREATE OR REPLACE FUNCTION rush.cmd_offer_respond (
  p_command_id        uuid,
  p_application_id    text,
  p_accept            boolean,
  p_expected_response text    DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'offer.respond', rush.kernel_input_hash(jsonb_build_array(p_application_id, p_accept, p_expected_response)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_result := rush.offer_apply_respond(p_command_id, 'offer.respond', p_application_id, p_accept, true, p_expected_response);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_offer_respond"(uuid, text, boolean, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_offer_respond"(uuid, text, boolean, text) FROM PUBLIC;
