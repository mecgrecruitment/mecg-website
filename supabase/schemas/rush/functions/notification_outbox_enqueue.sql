CREATE OR REPLACE FUNCTION rush.notification_outbox_enqueue()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform rush.job_enqueue(
    rush.mail_job_kind(new.template_key),
    jsonb_build_object('notification_id', new.id, 'cycle_id', new.cycle_id),
    now(), new.idempotency_key, 8, null);
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."notification_outbox_enqueue"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."notification_outbox_enqueue"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.notification_outbox_enqueue() FROM authenticated;
