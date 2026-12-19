CREATE OR REPLACE FUNCTION rush.release_reminder (
  reminder_kind text,
  subject_id    text,
  recipient_id  uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  delete from rush.reminders_sent s
  where s.kind = trim($1) and s.subject_id = $2 and s.recipient_id = $3;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."release_reminder"(text, text, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."release_reminder"(text, text, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.release_reminder(text, text, uuid) FROM authenticated;
