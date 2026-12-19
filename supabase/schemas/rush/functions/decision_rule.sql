CREATE OR REPLACE FUNCTION rush.decision_rule (
  p_code    text,
  p_message text DEFAULT NULL::text
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare
  v_message text := coalesce(p_message, rush.decision_blocker_message(p_code));
begin
  raise exception '%', v_message using errcode = 'P0001',
    detail = jsonb_build_object('code', p_code,
      'blockers', jsonb_build_array(jsonb_build_object('code', p_code, 'message', v_message)))::text;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_rule"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_rule"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_rule(text, text) FROM authenticated;
