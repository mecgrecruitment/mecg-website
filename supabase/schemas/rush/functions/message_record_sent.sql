CREATE OR REPLACE FUNCTION rush.message_record_sent (
  p_job_id         uuid,
  p_application_id text,
  p_kind           text,
  p_recipient      text,
  p_subject        text
)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  insert into rush.messages (cycle_id, application_id, recipient, subject, kind, delivered, source_job_id)
  select a.cycle_id, a.id, trim(p_recipient), trim(p_subject), trim(p_kind), true, p_job_id
  from rush.applications a where a.id = p_application_id
  on conflict (source_job_id) do nothing;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."message_record_sent"(uuid, text, text, text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."message_record_sent"(uuid, text, text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.message_record_sent(uuid, text, text, text, text) FROM authenticated;
