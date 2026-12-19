-- Schedule one job per reminder obligation. Keep the existing mail kind and
-- stable delivery key so the immediately preceding worker can deliver it too.
-- A scheduled row holds identifiers only until the worker takes the first lease.

create function rush.reminder_obligations(
  p_kind text, p_subject_id text, p_recipient_id uuid, p_cycle_id text
) returns table (
  kind text, subject_id text, recipient_id uuid, cycle_id text, due_at timestamptz,
  email text, recipient_name text, detail text
)
language sql stable security definer set search_path = '' as $$
  select distinct 'EVALUATION_DUE'::text, r.id, a.evaluator_id, r.cycle_id, r.closes_at,
    p.primary_email, p.display_name, r.name
  from rush.evaluation_assignments a
  join rush.rounds r on r.id = a.round_id
  join rush.profiles p on p.id = a.evaluator_id
  where (p_kind is null or p_kind = 'EVALUATION_DUE')
    and (p_subject_id is null or r.id = p_subject_id)
    and (p_recipient_id is null or a.evaluator_id = p_recipient_id)
    and (p_cycle_id is null or r.cycle_id = p_cycle_id)
    and r.status = 'ACTIVE' and r.closes_at is not null
    and a.status in ('ASSIGNED', 'IN_PROGRESS') and p.active and p.primary_email is not null
  union all
  select 'APPLICATION_DRAFT'::text, app.id, p.id, c.id, c.closes_at,
    p.primary_email, coalesce(nullif(trim(p.display_name), ''), pnm.name), c.name
  from rush.applications app
  join rush.rush_cycles c on c.id = app.cycle_id
  join rush.pnms pnm on pnm.id = app.pnm_id
  join rush.profiles p on p.id = pnm.auth_user_id
  where (p_kind is null or p_kind = 'APPLICATION_DRAFT')
    and (p_subject_id is null or app.id = p_subject_id)
    and (p_recipient_id is null or p.id = p_recipient_id)
    and (p_cycle_id is null or c.id = p_cycle_id)
    and app.status = 'DRAFT' and c.status = 'OPEN' and c.closes_at is not null
    and p.active and p.primary_email is not null;
$$;

create function rush.schedule_reminder_obligations(
  p_kind text, p_subject_id text, p_recipient_id uuid, p_cycle_id text
) returns void
language sql security definer set search_path = '' as $$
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
$$;

create function rush.schedule_reminder_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  case tg_table_name
    when 'applications' then
      if tg_op = 'UPDATE' then
        if (old.status, old.pnm_id, old.cycle_id) is not distinct from (new.status, new.pnm_id, new.cycle_id) then
          return null;
        end if;
      end if;
      perform rush.schedule_reminder_obligations('APPLICATION_DRAFT', new.id, null, null);
    when 'evaluation_assignments' then
      if tg_op = 'UPDATE' then
        if (old.status, old.evaluator_id, old.round_id) is not distinct from (new.status, new.evaluator_id, new.round_id) then
          return null;
        end if;
      end if;
      perform rush.schedule_reminder_obligations('EVALUATION_DUE', new.round_id, new.evaluator_id, null);
    when 'rush_cycles' then
      perform rush.schedule_reminder_obligations('APPLICATION_DRAFT', null, null, new.id);
    when 'rounds' then
      perform rush.schedule_reminder_obligations('EVALUATION_DUE', new.id, null, null);
    when 'profiles' then
      perform rush.schedule_reminder_obligations(null, null, new.id, null);
    when 'pnms' then
      if new.auth_user_id is not null then
        perform rush.schedule_reminder_obligations('APPLICATION_DRAFT', a.id, new.auth_user_id, null)
        from rush.applications a where a.pnm_id = new.id and a.status = 'DRAFT';
      end if;
    when 'reminders_sent' then
      -- A scheduled job may hold a row lock while claiming this ledger entry.
      -- Let existing jobs retry in their own transaction.
      if not exists (
        select 1 from rush.job j where j.idempotency_key =
          'reminder:' || old.kind || ':' || old.subject_id || ':' || old.recipient_id
      ) then
        perform rush.schedule_reminder_obligations(old.kind, old.subject_id, old.recipient_id, null);
      end if;
  end case;
  return null;
end;
$$;

create trigger schedule_reminder_on_draft_insert after insert on rush.applications
for each row when (new.status = 'DRAFT') execute function rush.schedule_reminder_change();
create trigger schedule_reminder_on_draft_change after update of status, pnm_id, cycle_id on rush.applications
for each row when (new.status = 'DRAFT') execute function rush.schedule_reminder_change();
create trigger schedule_reminder_on_assignment_insert after insert on rush.evaluation_assignments
for each row when (new.status in ('ASSIGNED', 'IN_PROGRESS')) execute function rush.schedule_reminder_change();
create trigger schedule_reminder_on_assignment_change after update of status, evaluator_id, round_id on rush.evaluation_assignments
for each row when (new.status in ('ASSIGNED', 'IN_PROGRESS')) execute function rush.schedule_reminder_change();
create trigger schedule_reminder_on_cycle_window after update of status, closes_at on rush.rush_cycles
for each row when (new.status = 'OPEN' and (old.status, old.closes_at) is distinct from (new.status, new.closes_at))
execute function rush.schedule_reminder_change();
create trigger schedule_reminder_on_round_window after update of status, closes_at on rush.rounds
for each row when (new.status = 'ACTIVE' and (old.status, old.closes_at) is distinct from (new.status, new.closes_at))
execute function rush.schedule_reminder_change();
create trigger schedule_reminder_on_recipient_change after update of active, primary_email on rush.profiles
for each row when (new.active and new.primary_email is not null and
  (old.active, old.primary_email) is distinct from (new.active, new.primary_email))
execute function rush.schedule_reminder_change();
create trigger schedule_reminder_on_applicant_link after update of auth_user_id on rush.pnms
for each row when (old.auth_user_id is distinct from new.auth_user_id)
execute function rush.schedule_reminder_change();
-- The pre-queue worker releases its claim after failed delivery. The scheduler
-- recovers the obligation if the ledger entry predated the scheduled job.
create trigger schedule_reminder_after_legacy_release after delete on rush.reminders_sent
for each row when (old.kind in ('APPLICATION_DRAFT', 'EVALUATION_DUE'))
execute function rush.schedule_reminder_change();

create function rush.materialize_scheduled_reminder(p_payload jsonb)
returns table (mail_payload jsonb, next_run_at timestamptz)
language plpgsql security definer set search_path = '' as $$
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
$$;

-- An older daily route asks which reminders are due before claiming directly.
-- The ledger arbitrates between it and the scheduled job.
create or replace function rush.pending_reminders() returns jsonb
language sql stable security definer set search_path = '' as $$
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
$$;

-- The compatibility route uses the returned count to nudge the drain. It does
-- not need to scan or claim the underlying obligation to do so.
create or replace function rush.enqueue_reminders() returns integer
language sql stable security definer set search_path = '' as $$
  select case when auth.role() is distinct from 'service_role' then 0
    else (select count(*)::integer from rush.job j
      where j.kind = 'mail.reminder' and j.status = 'QUEUED' and j.run_at <= now())
  end;
$$;

revoke all on function rush.reminder_obligations(text, text, uuid, text),
  rush.schedule_reminder_obligations(text, text, uuid, text), rush.schedule_reminder_change(),
  rush.materialize_scheduled_reminder(jsonb)
from public, anon, authenticated, service_role;

-- Cover obligations that already existed when this migration ran.
select rush.schedule_reminder_obligations(null, null, null, null);

create or replace function rush.job_claim(p_kind_filter text[] DEFAULT NULL::text[], p_limit integer DEFAULT 10, p_lease_seconds integer DEFAULT 60) RETURNS SETOF rush.job
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  candidate rush.job%rowtype;
  inspected integer := 0;
  leased integer := 0;
  batch_size integer;
  selected integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 200 or p_lease_seconds is null or p_lease_seconds < 1 then
    raise exception 'invalid claim limits' using errcode = '22023';
  end if;

  with exhausted as (
    select j.id from rush.job j
    where j.status = 'RUNNING' and j.lease_until < now() and j.attempts >= j.max_attempts
      and (p_kind_filter is null or j.kind = any (p_kind_filter))
    for update skip locked
  )
  update rush.job j
  set status = 'DEAD', lease_until = null, lease_token = null, finished_at = now(),
      last_error = left(coalesce(j.last_error || '; ', '') || 'lease expired on final attempt', 2000)
  from exhausted e where j.id = e.id;

  -- Rows that became ineligible must not block a later ready job. Bound how
  -- much stale work one call can discard so it leaves time for delivery.
  loop
    batch_size := least(p_limit - leased, 200 - inspected);
    selected := 0;
    for candidate in
      with picked as materialized (
        select j.*
        from rush.job j
        where ((j.status = 'QUEUED' and j.run_at <= now())
            or (j.status = 'RUNNING' and j.lease_until < now() and j.attempts < j.max_attempts))
          and (p_kind_filter is null or j.kind = any (p_kind_filter))
        order by j.run_at, j.created_at, j.id
        limit batch_size
        for update skip locked
      ), resolved as materialized (
        select p.id, r.mail_payload as payload, r.next_run_at
        from picked p
        cross join lateral rush.materialize_scheduled_reminder(p.payload) r
        where p.kind = 'mail.reminder' and p.payload ? 'subject_id' and not p.payload ? 'email'
        union all
        select p.id, p.payload, null::timestamptz
        from picked p
        where not (p.kind = 'mail.reminder' and p.payload ? 'subject_id' and not p.payload ? 'email')
      ), updated as (
        update rush.job j
        set status = (case when r.payload is not null then 'RUNNING'
                           when r.next_run_at is not null then 'QUEUED' else 'DONE' end)::rush.job_status,
            payload = coalesce(r.payload, j.payload),
            run_at = coalesce(r.next_run_at, j.run_at),
            attempts = j.attempts + case when r.payload is not null then 1 else 0 end,
            lease_until = case when r.payload is not null then now() + make_interval(secs => p_lease_seconds) end,
            lease_token = case when r.payload is not null then gen_random_uuid() end,
            finished_at = case when r.payload is null and r.next_run_at is null then now() end
        from resolved r
        where j.id = r.id
        returning j.*
      )
      select * from updated order by run_at, created_at, id
    loop
      selected := selected + 1;
      if candidate.status = 'RUNNING' then
        leased := leased + 1;
        return next candidate;
      end if;
    end loop;
    inspected := inspected + selected;
    exit when leased = p_limit or inspected = 200 or selected < batch_size;
  end loop;
end;
$$;
