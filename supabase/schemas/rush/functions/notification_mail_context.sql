CREATE OR REPLACE FUNCTION rush.notification_mail_context (
  p_notification_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  item rush.notification_outbox%rowtype;
  result jsonb;
begin
  select * into item from rush.notification_outbox where id = p_notification_id;
  if item.id is null then raise exception 'notification missing' using errcode = 'P0002'; end if;
  if item.status = 'SENT' then return null; end if;

  if item.template_key = 'APPLICATION_RECEIVED' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'applicantName', p.name
    ) into result
    from rush.applications a join rush.pnms p on p.id = a.pnm_id
    where a.id = item.application_id;
  elsif item.template_key = 'DECISION_RELEASED' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'decisionOutcome', d.outcome::text,
      'applicantName', p.name
    ) into result
    from rush.decisions d
    join rush.applications a on a.id = d.application_id
    join rush.pnms p on p.id = a.pnm_id
    where d.id = item.decision_id and a.id = item.application_id;
  elsif item.template_key = 'EVENT_CANCELLED' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'eventName', e.name,
      'eventStartsAt', e.starts_at, 'eventLocation', e.location, 'applicantName', p.name
    ) into result
    from rush.events e
    join rush.applications a on a.id = item.application_id
    join rush.pnms p on p.id = a.pnm_id
    where e.id = item.event_id;
  elsif item.template_key = 'SPEED_DATING_INVITATION' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'applicantName', p.name,
      'roundName', r.name, 'roundOpensAt', r.opens_at, 'roundClosesAt', r.closes_at
    ) into result
    from rush.round_participations rp
    join rush.rounds r on r.id = rp.round_id
    join rush.applications a on a.id = rp.application_id
    join rush.pnms p on p.id = a.pnm_id
    where rp.id = item.round_participation_id and a.id = item.application_id;
  elsif item.template_key = 'EVALUATION_ASSIGNED' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'applicantName', pnm.name,
      'evaluatorName', evaluator.display_name, 'roundName', r.name,
      'roundOpensAt', r.opens_at, 'roundClosesAt', r.closes_at,
      'assignmentId', ea.id
    ) into result
    from rush.evaluation_assignments ea
    join rush.rounds r on r.id = ea.round_id
    join rush.applications a on a.id = ea.application_id
    join rush.pnms pnm on pnm.id = a.pnm_id
    join rush.profiles evaluator on evaluator.id = ea.evaluator_id
    where ea.id = item.evaluation_assignment_id and a.id = item.application_id;
  end if;
  if result is null then raise exception 'notification source missing' using errcode = 'P0002'; end if;
  return result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."notification_mail_context"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."notification_mail_context"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.notification_mail_context(text) FROM authenticated;
