CREATE OR REPLACE FUNCTION rush.schedule_reminder_obligations (
  p_kind         text,
  p_subject_id   text,
  p_recipient_id uuid,
  p_cycle_id     text
)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  insert into rush.job as j (kind, payload, run_at, idempotency_key, max_attempts)
  select 'mail.reminder',
    jsonb_build_object('kind', r.kind, 'subject_id', r.subject_id,
      'recipient_id', r.recipient_id, 'cycle_id', r.cycle_id),
    r.due_at - interval '48 hours',
    'reminder:' || r.kind || ':' || r.subject_id || ':' || r.recipient_id, 8
  from rush.reminder_obligations(p_kind, p_subject_id, p_recipient_id, p_cycle_id) r
  where r.due_at >= now()
    and not exists (
      select 1 from rush.reminders_sent s
      where (s.kind, s.subject_id, s.recipient_id) = (r.kind, r.subject_id, r.recipient_id)
    )
  order by r.kind, r.subject_id, r.recipient_id
  on conflict (idempotency_key) do update
    set run_at = excluded.run_at, payload = excluded.payload, status = 'QUEUED', finished_at = null
    where j.kind = 'mail.reminder' and j.attempts = 0 and j.status in ('QUEUED', 'DONE')
      and j.payload ? 'subject_id'
      and (j.status = 'DONE' or j.run_at is distinct from excluded.run_at or j.payload is distinct from excluded.payload);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."schedule_reminder_obligations"(text, text, uuid, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."schedule_reminder_obligations"(text, text, uuid, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.schedule_reminder_obligations(text, text, uuid, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.schedule_reminder_obligations(text, text, uuid, text) FROM service_role;
