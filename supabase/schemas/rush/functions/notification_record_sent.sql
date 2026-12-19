CREATE OR REPLACE FUNCTION rush.notification_record_sent (
  p_notification_id text,
  p_provider_id     text
)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  update rush.notification_outbox
  set provider_message_id = nullif(left(trim(p_provider_id), 200), '')
  where id = p_notification_id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."notification_record_sent"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."notification_record_sent"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.notification_record_sent(text, text) FROM authenticated;
