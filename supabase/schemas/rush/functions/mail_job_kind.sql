CREATE OR REPLACE FUNCTION rush.mail_job_kind (
  p_template_key text
)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select case p_template_key
    when 'APPLICATION_RECEIVED' then 'mail.application_receipt'
    when 'DECISION_RELEASED' then 'mail.decision'
    when 'EVENT_CANCELLED' then 'mail.event_cancelled'
    when 'SPEED_DATING_INVITATION' then 'mail.speed_dating_invitation'
    when 'EVALUATION_ASSIGNED' then 'mail.evaluation_assigned'
  end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."mail_job_kind"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."mail_job_kind"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.mail_job_kind(text) FROM authenticated;
