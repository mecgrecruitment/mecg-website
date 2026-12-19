CREATE OR REPLACE FUNCTION rush.retry_notification (
  target_notification_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  item rush.notification_outbox%rowtype;
  v_job rush.job%rowtype;
begin
  select * into item from rush.notification_outbox where id = target_notification_id for update;
  if item.id is null then raise exception 'notification missing' using errcode = 'P0002'; end if;
  if rush.actor_id() is null or not rush.has_cycle_role(item.cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  if item.status = 'SENT' then raise exception 'notification already sent' using errcode = '55000'; end if;

  select * into v_job from rush.job where idempotency_key = item.idempotency_key for update;
  if v_job.id is null then
    perform rush.job_enqueue(rush.mail_job_kind(item.template_key),
      jsonb_build_object('notification_id', item.id, 'cycle_id', item.cycle_id),
      now(), item.idempotency_key, 8, null);
    update rush.notification_outbox set status = 'PENDING', next_attempt_at = now() where id = item.id;
  elsif v_job.status = 'DEAD' then
    perform rush.job_requeue(v_job.id);
  end if;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), item.cycle_id, 'NOTIFICATION_RETRY_REQUESTED', 'Notification', item.id,
          jsonb_build_object('attemptCount', item.attempt_count));
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."retry_notification"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."retry_notification"(text) FROM PUBLIC;
