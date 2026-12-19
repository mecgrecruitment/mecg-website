CREATE OR REPLACE FUNCTION rush.pending_reminders()
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select case when auth.role() is distinct from 'service_role' then '[]'::jsonb
  else coalesce((
    select jsonb_agg(jsonb_build_object('kind', r.kind, 'subjectId', r.subject_id, 'recipientId', r.recipient_id,
      'email', r.email, 'name', r.recipient_name, 'detail', r.detail, 'dueAt', r.due_at))
    from rush.reminder_obligations(null, null, null, null) r
    where r.due_at between now() and now() + interval '48 hours'
      and not exists (
        select 1 from rush.reminders_sent s
        where (s.kind, s.subject_id, s.recipient_id) = (r.kind, r.subject_id, r.recipient_id)
      )
  ), '[]'::jsonb) end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."pending_reminders"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."pending_reminders"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.pending_reminders() FROM authenticated;
