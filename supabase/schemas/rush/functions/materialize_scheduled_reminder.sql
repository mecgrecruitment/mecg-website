CREATE OR REPLACE FUNCTION rush.materialize_scheduled_reminder (
  p_payload jsonb
)
  RETURNS TABLE (
    mail_payload jsonb,
    next_run_at  timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  obligation record;
begin
  if coalesce(p_payload->>'kind', '') not in ('APPLICATION_DRAFT', 'EVALUATION_DUE')
     or p_payload->>'subject_id' is null or p_payload->>'recipient_id' is null
     or p_payload->>'cycle_id' is null then
    return query select null::jsonb, null::timestamptz;
    return;
  end if;
  select * into obligation
  from rush.reminder_obligations(
    p_payload->>'kind', p_payload->>'subject_id',
    (p_payload->>'recipient_id')::uuid, p_payload->>'cycle_id'
  );
  if not found or obligation.due_at < now() then
    return query select null::jsonb, null::timestamptz;
    return;
  end if;
  if obligation.due_at > now() + interval '48 hours' then
    return query select null::jsonb, obligation.due_at - interval '48 hours';
    return;
  end if;

  insert into rush.reminders_sent (kind, subject_id, recipient_id)
  values (obligation.kind, obligation.subject_id, obligation.recipient_id)
  on conflict on constraint reminders_sent_kind_subject_id_recipient_id_key do nothing;
  if not found then
    -- A pre-queue worker may have claimed the obligation and still be sending.
    -- Check again if there is time left for that worker to release its claim.
    return query select null::jsonb, case when now() < obligation.due_at
      then least(now() + interval '15 minutes', obligation.due_at) end;
    return;
  end if;

  return query select p_payload || jsonb_build_object(
    'email', obligation.email, 'name', obligation.recipient_name,
    'detail', obligation.detail, 'due_at', obligation.due_at
  ), null::timestamptz;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."materialize_scheduled_reminder"(jsonb) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."materialize_scheduled_reminder"(jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.materialize_scheduled_reminder(jsonb) FROM authenticated;

REVOKE ALL ON FUNCTION rush.materialize_scheduled_reminder(jsonb) FROM service_role;
