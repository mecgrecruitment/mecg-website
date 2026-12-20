-- A lost acknowledgement is different from a provider rejection. Keep the
-- earliest uncertain attempt across subsequent retries, even if a later one
-- fails for a different reason. An expired lease is also uncertain.
alter table rush.notification_outbox add column uncertain_since timestamptz;
update rush.notification_outbox set uncertain_since = created_at
where status <> 'SENT' and attempt_count > 0
  and (status = 'PROCESSING' or attempt_count > 1 or
    not coalesce(last_error_category = 'NOT_CONFIGURED' or
      (last_error_category ~ '^HTTP_4[0-9]{2}$' and last_error_category not in ('HTTP_408', 'HTTP_409')), false));

-- Keep the current run and the last good finish only. These are global
-- worker timestamps. No address, payload, or cross-cycle counts are exposed.
create table rush.notification_worker_state (
  singleton boolean primary key default true check (singleton),
  run_id uuid not null,
  started_at timestamptz not null,
  finished_at timestamptz,
  last_success_at timestamptz,
  outcome text not null check (outcome in ('RUNNING', 'SUCCESS', 'DEGRADED'))
);
alter table rush.notification_worker_state enable row level security;
alter table rush.notification_worker_state force row level security;
revoke all on table rush.notification_worker_state from public, anon, authenticated, service_role;

-- Resend keeps an idempotency key for 24 hours. Reserve the existing ten
-- minute lease inside that window. Never silently issue a fresh key.
-- https://resend.com/docs/dashboard/emails/idempotency-keys
create function rush.notification_must_hold(item rush.notification_outbox, checked_at timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select item.attempt_count >= item.max_attempts
    or coalesce(item.uncertain_since, case when item.status = 'PROCESSING'
      then coalesce(item.last_attempt_at, item.created_at) end, 'infinity'::timestamptz)
      <= checked_at - interval '23 hours 50 minutes';
$$;
revoke all on function rush.notification_must_hold(rush.notification_outbox, timestamptz)
  from public, anon, authenticated, service_role;

-- Workers share a lease. Individual sends still use a separate row lock and
-- lease, so an interactive send racing this snapshot cannot claim twice.
create function rush.begin_notification_run()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_run uuid;
  held integer;
  ids jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  insert into rush.notification_worker_state as worker (run_id, started_at, outcome)
  values (gen_random_uuid(), now(), 'RUNNING')
  on conflict (singleton) do update
    set run_id = excluded.run_id, started_at = now(), finished_at = null, outcome = 'RUNNING'
    where worker.outcome <> 'RUNNING' or worker.started_at <= now() - interval '10 minutes'
  returning run_id into current_run;
  if current_run is null then return jsonb_build_object('busy', true); end if;

  with stopped as (
    select q.id from rush.notification_outbox q
    where q.status in ('PENDING', 'PROCESSING') and q.next_attempt_at <= now()
      and rush.notification_must_hold(q, now())
    order by q.next_attempt_at, q.created_at, q.id
    limit 100 for update skip locked
  )
  update rush.notification_outbox q set status = 'FAILED',
    uncertain_since = case when q.status = 'PROCESSING'
      then coalesce(q.uncertain_since, q.last_attempt_at, q.created_at) else q.uncertain_since end,
    last_error_category = case when q.status = 'PROCESSING' or q.uncertain_since is not null
      then 'PROVIDER_UNCONFIRMED' else coalesce(q.last_error_category, 'ATTEMPTS_EXHAUSTED') end
  from stopped where q.id = stopped.id;
  get diagnostics held = row_count;

  select coalesce(jsonb_agg(due.id order by due.next_attempt_at, due.created_at, due.id), '[]'::jsonb)
    into ids from (
      select q.id, q.next_attempt_at, q.created_at from rush.notification_outbox q
      where q.status in ('PENDING', 'PROCESSING') and q.next_attempt_at <= now()
        and not rush.notification_must_hold(q, now())
      order by q.next_attempt_at, q.created_at, q.id limit 25
    ) due;
  return jsonb_build_object('runId', current_run, 'held', held, 'ids', ids);
end;
$$;

create function rush.finish_notification_run(target_run_id uuid, healthy boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  update rush.notification_worker_state set finished_at = now(),
    last_success_at = case when healthy then now() else last_success_at end,
    outcome = case when healthy then 'SUCCESS' else 'DEGRADED' end
  where run_id = target_run_id and outcome = 'RUNNING';
  return found;
end;
$$;
revoke all on function rush.begin_notification_run(), rush.finish_notification_run(uuid, boolean)
  from public, anon, authenticated;
grant execute on function rush.begin_notification_run(), rush.finish_notification_run(uuid, boolean)
  to service_role;

-- Retain the five template projections. Only an unexpired, eligible claim
-- advances the attempt counter. Recovery is also checked on direct calls.
create or replace function rush.claim_notification(target_notification_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item rush.notification_outbox%rowtype;
  result jsonb;
  risk_since timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  select * into item from rush.notification_outbox where id = target_notification_id for update;
  if item.id is null then raise exception 'notification missing' using errcode = 'P0002'; end if;
  if item.status not in ('PENDING', 'PROCESSING') or item.next_attempt_at > now() then return null; end if;
  risk_since := case when item.status = 'PROCESSING'
    then coalesce(item.uncertain_since, item.last_attempt_at, item.created_at) else item.uncertain_since end;
  if rush.notification_must_hold(item, now()) then
    update rush.notification_outbox set status = 'FAILED', uncertain_since = risk_since,
      last_error_category = case when risk_since is not null then 'PROVIDER_UNCONFIRMED'
        else coalesce(item.last_error_category, 'ATTEMPTS_EXHAUSTED') end
      where id = item.id;
    return null;
  end if;
  update rush.notification_outbox
    set status = 'PROCESSING', attempt_count = attempt_count + 1,
        last_attempt_at = now(), next_attempt_at = now() + interval '10 minutes',
        uncertain_since = risk_since
    where id = item.id returning * into item;

  if item.template_key = 'APPLICATION_RECEIVED' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'applicantName', p.name
    ) into result
    from rush.applications a
    join rush.pnms p on p.id = a.pnm_id
    where a.id = item.application_id and a.cycle_id = item.cycle_id and p.contact = item.recipient;
  elsif item.template_key = 'DECISION_RELEASED' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'decisionOutcome', d.outcome::text,
      'applicantName', p.name
    ) into result
    from rush.decisions d
    join rush.applications a on a.id = d.application_id
    join rush.pnms p on p.id = a.pnm_id
    where d.id = item.decision_id and d.cycle_id = item.cycle_id and d.status = 'RELEASED'
      and a.id = item.application_id and a.cycle_id = item.cycle_id and p.contact = item.recipient;
  elsif item.template_key = 'EVENT_CANCELLED' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'eventName', e.name,
      'eventStartsAt', e.starts_at, 'eventLocation', e.location, 'applicantName', p.name
    ) into result
    from rush.events e
    join rush.applications a on a.id = item.application_id
    join rush.pnms p on p.id = a.pnm_id
    where e.id = item.event_id and e.cycle_id = item.cycle_id and e.status = 'CANCELLED'
      and a.cycle_id = item.cycle_id and p.contact = item.recipient;
  elsif item.template_key = 'SPEED_DATING_INVITATION' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'applicantName', p.name,
      'roundName', r.name, 'roundOpensAt', r.opens_at, 'roundClosesAt', r.closes_at
    ) into result
    from rush.round_participations rp
    join rush.rounds r on r.id = rp.round_id
    join rush.applications a on a.id = rp.application_id
    join rush.pnms p on p.id = a.pnm_id
    where rp.id = item.round_participation_id and a.id = item.application_id
      and r.cycle_id = item.cycle_id and a.cycle_id = item.cycle_id and p.contact = item.recipient;
  elsif item.template_key = 'EVALUATION_ASSIGNED' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'applicantName', pnm.name,
      'evaluatorName', evaluator.display_name, 'roundName', r.name,
      'roundOpensAt', r.opens_at, 'roundClosesAt', r.closes_at,
      'assignmentId', ea.id
    ) into result
    from rush.evaluation_assignments ea
    join rush.rounds r on r.id = ea.round_id
    join rush.applications a on a.id = ea.application_id
    join rush.pnms pnm on pnm.id = a.pnm_id
    join rush.profiles evaluator on evaluator.id = ea.evaluator_id
    where ea.id = item.evaluation_assignment_id and a.id = item.application_id
      and r.cycle_id = item.cycle_id and a.cycle_id = item.cycle_id
      and ea.status not in ('RECUSED','MISSED') and evaluator.active and evaluator.primary_email = item.recipient
      and exists (select 1 from rush.memberships m where m.user_id = evaluator.id
        and m.cycle_id = item.cycle_id and m.active);
  end if;
  -- Raising here would roll back the claim and return this row to the
  -- front of every batch. Fail visibly without disclosing the old payload.
  if result is null or item.template_version <> 1 or item.recipient !~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+$' then
    update rush.notification_outbox set status = 'FAILED', last_error_category = 'SOURCE_UNAVAILABLE'
      where id = item.id;
    return jsonb_build_object('id',item.id,'status','FAILED','attempted',false);
  end if;
  return result;
end;
$$;

revoke all on function rush.claim_notification(text) from public, anon, authenticated;
grant execute on function rush.claim_notification(text) to service_role;

-- A new worker must encounter an absent RPC *before* any provider call
-- when pointed at a project that has not received this migration.
create function rush.claim_notification_attempt(target_notification_id text)
returns jsonb language sql security invoker set search_path = '' as $$
  select rush.claim_notification(target_notification_id);
$$;
revoke all on function rush.claim_notification_attempt(text) from public, anon, authenticated;
grant execute on function rush.claim_notification_attempt(text) to service_role;

-- A previous worker must not finish a later claim. Older instances without
-- the attempt number may finish only an original, unambiguous lease.
drop function rush.complete_notification(text, boolean, text, text, boolean);
create function rush.complete_notification(
  target_notification_id text,
  was_delivered boolean,
  provider_id text default null,
  error_category text default null,
  should_retry boolean default false,
  expected_attempt integer default null
) returns text language plpgsql security definer set search_path = '' as $$
declare
  item rush.notification_outbox%rowtype;
  category text := coalesce(nullif(left(trim(error_category), 60), ''), 'UNKNOWN');
  receipt text := nullif(left(trim(provider_id), 200), '');
  next_status text;
  next_time timestamptz;
  risk_since timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  select * into item from rush.notification_outbox where id = target_notification_id for update;
  if item.id is null then raise exception 'notification missing' using errcode = 'P0002'; end if;
  if (expected_attempt is not null and expected_attempt <> item.attempt_count)
     or (expected_attempt is null and (item.attempt_count <> 1 or item.uncertain_since is not null)) then
    raise exception 'notification claim changed' using errcode = '55000';
  end if;
  if item.status = 'SENT' then return 'SENT'; end if;
  if item.status <> 'PROCESSING' then
    raise exception 'notification is not claimed' using errcode = '55000';
  end if;
  if was_delivered and receipt is not null then
    update rush.notification_outbox set status = 'SENT', sent_at = now(), next_attempt_at = now(),
      provider_message_id = receipt, last_error_category = null, uncertain_since = null
    where id = item.id;
    return 'SENT';
  end if;

  if was_delivered then category := 'MISSING_RECEIPT'; end if;
  risk_since := item.uncertain_since;
  if category <> 'NOT_CONFIGURED' and not (
    category ~ '^HTTP_4[0-9]{2}$' and category not in ('HTTP_408', 'HTTP_409')
  ) then
    risk_since := coalesce(item.uncertain_since, item.last_attempt_at, item.created_at);
  end if;
  next_time := now() + make_interval(mins => least(360, 5 * (2 ^ greatest(0, item.attempt_count - 1))::integer));
  next_status := case when (should_retry or was_delivered)
    and item.attempt_count < item.max_attempts
    and (risk_since is null or next_time < risk_since + interval '23 hours 50 minutes')
    then 'PENDING' else 'FAILED' end;
  update rush.notification_outbox set status = next_status, uncertain_since = risk_since,
    last_error_category = category, next_attempt_at = case when next_status = 'PENDING' then next_time else now() end
  where id = item.id;
  return next_status;
end;
$$;
revoke all on function rush.complete_notification(text, boolean, text, text, boolean, integer)
  from public, anon, authenticated;
grant execute on function rush.complete_notification(text, boolean, text, text, boolean, integer) to service_role;

-- Retry only the specific failed attempt an operator reviewed. A refresh,
-- stale tab, interrupted click or second operator cannot reset an active lease.
drop function rush.retry_notification(text);
create function rush.retry_notification(target_notification_id text, expected_attempt integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := rush.actor_id();
  item rush.notification_outbox%rowtype;
begin
  select * into item from rush.notification_outbox
    where id = target_notification_id
      and rush.has_cycle_role(cycle_id, array['BOARD','OWNER']::rush.member_role[])
    for update;
  if actor is null or item.id is null then
    raise exception 'Board role required' using errcode = '42501';
  end if;
  if item.status <> 'FAILED' or item.attempt_count is distinct from expected_attempt then
    raise exception 'This email changed. Refresh to check its current status.' using errcode = '55000';
  end if;
  if item.uncertain_since is not null or item.provider_message_id is not null then
    raise exception 'Check the provider record before any new send.' using errcode = '55000';
  end if;
  if item.attempt_count >= 8 then raise exception 'Attempt limit reached' using errcode = '55000'; end if;

  update rush.notification_outbox set status = 'PENDING', next_attempt_at = now(),
    max_attempts = greatest(max_attempts, attempt_count + 1)
  where id = item.id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, item.cycle_id, 'NOTIFICATION_RETRY_REQUESTED', 'Notification', item.id,
          jsonb_build_object('attemptCount', item.attempt_count));
end;
$$;
revoke all on function rush.retry_notification(text, integer) from public, anon, service_role;
grant execute on function rush.retry_notification(text, integer) to authenticated;

create function rush.notification_delivery_summary(target_cycle_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  totals jsonb;
  worker jsonb;
begin
  if rush.actor_id() is null
     or rush.has_cycle_role(target_cycle_id, array['BOARD','OWNER']::rush.member_role[]) is not true then
    raise exception 'Board role required' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'checkedAt', now(),
    'pending', count(*) filter (where status = 'PENDING'),
    'processing', count(*) filter (where status = 'PROCESSING'),
    'sent', count(*) filter (where status = 'SENT'),
    'failed', count(*) filter (where status = 'FAILED'),
    'held', count(*) filter (where status = 'FAILED' and (uncertain_since is not null or provider_message_id is not null)),
    'due', count(*) filter (where status in ('PENDING','PROCESSING') and next_attempt_at <= now()),
    'oldestDueAt', min(next_attempt_at) filter (where status in ('PENDING','PROCESSING') and next_attempt_at <= now())
  ) into totals from rush.notification_outbox where cycle_id = target_cycle_id;
  select jsonb_build_object(
    'startedAt', started_at, 'finishedAt', finished_at, 'lastSuccessAt', last_success_at,
    'outcome', case when outcome = 'RUNNING' and started_at <= now() - interval '10 minutes'
      then 'INTERRUPTED' else outcome end
  ) into worker from rush.notification_worker_state;
  return totals || jsonb_build_object('worker', worker);
end;
$$;
revoke all on function rush.notification_delivery_summary(text) from public, anon, service_role;
grant execute on function rush.notification_delivery_summary(text) to authenticated;
