CREATE OR REPLACE FUNCTION rush.enqueue_reminders()
  RETURNS integer
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select case when auth.role() is distinct from 'service_role' then 0
    else (select count(*)::integer from rush.job j
      where j.kind = 'mail.reminder' and j.status = 'QUEUED' and j.run_at <= now())
  end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."enqueue_reminders"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."enqueue_reminders"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.enqueue_reminders() FROM authenticated;
