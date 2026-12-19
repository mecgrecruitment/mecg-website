CREATE OR REPLACE FUNCTION rush.complete_notification (
  target_notification_id text,
  was_delivered          boolean,
  provider_id            text    DEFAULT NULL::text,
  error_category         text    DEFAULT NULL::text,
  should_retry           boolean DEFAULT false
)
  RETURNS text
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_status text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  select case o.status when 'SENT' then 'SENT' when 'FAILED' then 'FAILED' else 'PENDING' end into v_status
  from rush.notification_outbox o where o.id = target_notification_id;
  if v_status is null then raise exception 'notification missing' using errcode = 'P0002'; end if;
  return v_status;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."complete_notification"(text, boolean, text, text, boolean) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."complete_notification"(text, boolean, text, text, boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.complete_notification(text, boolean, text, text, boolean) FROM authenticated;
