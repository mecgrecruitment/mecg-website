CREATE OR REPLACE FUNCTION rush.job_mirror_notification()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if new.kind not like 'mail.%' or not (new.payload ? 'notification_id') then
    return new;
  end if;
  if new.status = 'RUNNING' then
    update rush.notification_outbox
    set status = 'PROCESSING', attempt_count = new.attempts, max_attempts = new.max_attempts,
        last_attempt_at = now(), next_attempt_at = new.lease_until
    where id = new.payload->>'notification_id' and status <> 'SENT';
  elsif new.status = 'QUEUED' then
    update rush.notification_outbox
    set status = 'PENDING', attempt_count = new.attempts, max_attempts = new.max_attempts,
        next_attempt_at = new.run_at,
        last_error_category = case when new.last_error is null then last_error_category
                                   else rush.job_error_category(new.last_error) end
    where id = new.payload->>'notification_id' and status <> 'SENT';
  elsif new.status = 'DONE' then
    update rush.notification_outbox
    set status = 'SENT', attempt_count = new.attempts, sent_at = coalesce(sent_at, now()),
        next_attempt_at = now(), last_error_category = null
    where id = new.payload->>'notification_id' and status <> 'SENT';
  elsif new.status = 'DEAD' then
    update rush.notification_outbox
    set status = 'FAILED', attempt_count = new.attempts, max_attempts = new.max_attempts,
        next_attempt_at = now(), last_error_category = rush.job_error_category(new.last_error)
    where id = new.payload->>'notification_id' and status <> 'SENT';
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_mirror_notification"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_mirror_notification"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_mirror_notification() FROM authenticated;
