CREATE OR REPLACE FUNCTION rush.application_receipt_enqueue (
  p_application_id text
)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  insert into rush.notification_outbox(cycle_id, application_id, recipient, template_key, template_version, idempotency_key)
  select a.cycle_id, a.id, p.contact, 'APPLICATION_RECEIVED', 1, 'application-received:' || a.id
  from rush.applications a join rush.pnms p on p.id = a.pnm_id
  where a.id = p_application_id
  on conflict (idempotency_key) do nothing;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."application_receipt_enqueue"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."application_receipt_enqueue"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.application_receipt_enqueue(text) FROM authenticated;
