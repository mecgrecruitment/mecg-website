CREATE OR REPLACE FUNCTION rush.claim_reminder (
  reminder_kind text,
  subject_id    text,
  recipient_id  uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  claimed_id text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  -- Positional $1/$2/$3 because the parameter names match the column names and
  -- PL/pgSQL would otherwise resolve them ambiguously.
  insert into rush.reminders_sent (kind, subject_id, recipient_id)
  values (trim($1), $2, $3)
  on conflict on constraint reminders_sent_kind_subject_id_recipient_id_key do nothing
  returning id into claimed_id;
  return claimed_id is not null;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."claim_reminder"(text, text, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."claim_reminder"(text, text, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.claim_reminder(text, text, uuid) FROM authenticated;
