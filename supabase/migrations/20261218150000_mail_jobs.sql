-- Clean-slate step 6: all mail through rush.job, a drain heartbeat, Board health
-- reads, a retry command and application submit as a kernel command.
--
-- Decision: rush.job is the only queue. notification_outbox stays as the delivery
-- LEDGER (who was mailed what, provider id, history) because the Board delivery
-- view, retry button and ten insert sites read and write it. An AFTER INSERT
-- trigger enqueues one job per outbox row in the same transaction, so every
-- existing writer (release_decision, event cancel, speed dating, receipts) gets a
-- job without patching any function body. A trigger on rush.job mirrors the
-- job's lease/retry/DEAD state back onto the ledger row, so the ledger can never
-- disagree with the queue and a row can no longer be stranded in PROCESSING.

-- ------------------------------------------------------------ ledger limits
-- Mail jobs get up to 8 attempts, and a Board retry grants more, so the ledger's
-- old 8-attempt cap no longer applies.
alter table rush.notification_outbox drop constraint notification_outbox_attempt_count_check;
alter table rush.notification_outbox drop constraint notification_outbox_max_attempts_check;
alter table rush.notification_outbox
  add constraint notification_outbox_attempt_count_check check (attempt_count between 0 and 25),
  add constraint notification_outbox_max_attempts_check check (max_attempts between 1 and 25);

-- ------------------------------------------------------------- mail job kinds
create function rush.mail_job_kind(p_template_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_template_key
    when 'APPLICATION_RECEIVED' then 'mail.application_receipt'
    when 'DECISION_RELEASED' then 'mail.decision'
    when 'EVENT_CANCELLED' then 'mail.event_cancelled'
    when 'SPEED_DATING_INVITATION' then 'mail.speed_dating_invitation'
    when 'EVALUATION_ASSIGNED' then 'mail.evaluation_assigned'
  end;
$$;

-- Failure text starts with an upper-case category ("HTTP_503: ...") written by the
-- worker. The ledger keeps only that category, as before.
create function rush.job_error_category(p_error text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(substring(p_error from '^[A-Z][A-Z0-9_]{1,59}'), 'UNKNOWN');
$$;

-- A summary that is safe to show on a Board page: single line, 200 characters,
-- addresses redacted.
create function rush.job_error_summary(p_error text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(regexp_replace(regexp_replace(coalesce(p_error, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+', '[email]', 'g'), '\s+', ' ', 'g'), 200);
$$;

create function rush.notification_outbox_enqueue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform rush.job_enqueue(
    rush.mail_job_kind(new.template_key),
    jsonb_build_object('notification_id', new.id, 'cycle_id', new.cycle_id),
    now(), new.idempotency_key, 8, null);
  return new;
end;
$$;
create trigger notification_outbox_enqueue_job
after insert on rush.notification_outbox
for each row execute function rush.notification_outbox_enqueue();

create function rush.job_mirror_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
$$;
create trigger job_mirror_notification_status
after update of status on rush.job
for each row when (old.status is distinct from new.status)
execute function rush.job_mirror_notification();

-- Read-only render context for one ledger row (the old claim_notification
-- payload without any state change). Null when already sent.
create function rush.notification_mail_context(p_notification_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  item rush.notification_outbox%rowtype;
  result jsonb;
begin
  select * into item from rush.notification_outbox where id = p_notification_id;
  if item.id is null then raise exception 'notification missing' using errcode = 'P0002'; end if;
  if item.status = 'SENT' then return null; end if;

  if item.template_key = 'APPLICATION_RECEIVED' then
    select jsonb_build_object(
      'id', item.id, 'recipient', item.recipient, 'templateKey', item.template_key,
      'templateVersion', item.template_version, 'attemptCount', item.attempt_count,
      'idempotencyKey', item.idempotency_key, 'applicantName', p.name
    ) into result
    from rush.applications a join rush.pnms p on p.id = a.pnm_id
    where a.id = item.application_id;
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
    where d.id = item.decision_id and a.id = item.application_id;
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
    where e.id = item.event_id;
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
    where rp.id = item.round_participation_id and a.id = item.application_id;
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
    where ea.id = item.evaluation_assignment_id and a.id = item.application_id;
  end if;
  if result is null then raise exception 'notification source missing' using errcode = 'P0002'; end if;
  return result;
end;
$$;

-- Called by the mail handler right after the provider accepts the message.
-- Status itself flips when the job completes (mirror trigger).
create function rush.notification_record_sent(p_notification_id text, p_provider_id text)
returns void
language sql
security definer
set search_path = ''
as $$
  update rush.notification_outbox
  set provider_message_id = nullif(left(trim(p_provider_id), 200), '')
  where id = p_notification_id;
$$;

-- The leased claim/complete pair is replaced by job_claim/job_complete.
--
-- Compatibility shims, kept for the rollout window only: the build that is deployed
-- when this migration runs (origin/main, src/lib/notifications.ts) still calls both.
-- They are safe no-ops that never send or change a row:
--   * claim_notification answers null, which that build reads as "not due" and
--     sends nothing. The job queue delivers the mail, so nothing is sent twice.
--   * complete_notification is only reached after a claim returned a payload, which
--     the shim never does; if called anyway it reports the ledger's current status
--     and writes nothing.
-- Both stay service_role-only, as before.
-- Drop after the release that removes the callers (docs/runbooks/job-drain-schedule.md).
create or replace function rush.claim_notification(target_notification_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return null;
end;
$$;

create or replace function rush.complete_notification(
  target_notification_id text,
  was_delivered boolean,
  provider_id text default null,
  error_category text default null,
  should_retry boolean default false
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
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
$$;
revoke all on function rush.claim_notification(text) from public, anon, authenticated;
revoke all on function rush.complete_notification(text, boolean, text, text, boolean) from public, anon, authenticated;
grant execute on function rush.claim_notification(text) to service_role;
grant execute on function rush.complete_notification(text, boolean, text, text, boolean) to service_role;

-- ------------------------------------------------------------ job primitives

-- Immediate DEAD for a permanent failure (bad request, unknown recipient), where
-- retrying cannot help.
create function rush.job_dead(p_job_id uuid, p_error text, p_lease_token uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update rush.job
  set status = 'DEAD', lease_until = null, lease_token = null, finished_at = now(),
      last_error = left(coalesce(p_error, 'unknown error'), 2000)
  where id = p_job_id and status = 'RUNNING'
    and (p_lease_token is null or lease_token = p_lease_token);
  return found;
end;
$$;

-- Internal: puts a DEAD job back in the queue with three more attempts.
create function rush.job_requeue(p_job_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A DEAD job whose payload was scrubbed (see job_drain_record) has nothing left to
  -- run, unless it is a mail job that rebuilds from its ledger row.
  update rush.job
  set status = 'QUEUED', run_at = now(), lease_until = null, lease_token = null, finished_at = null,
      attempts = least(attempts, 22), max_attempts = least(attempts, 22) + 3
  where id = p_job_id and status = 'DEAD'
    and (not (payload ? 'scrubbed') or payload ? 'notification_id');
  return found;
end;
$$;

create table rush.job_drain_state (
  singleton boolean primary key default true check (singleton),
  last_run_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  last_pruned_at timestamptz
);
insert into rush.job_drain_state (singleton) values (true);
create table rush.job_drain_run (
  id bigint generated always as identity primary key,
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  claimed integer not null default 0,
  done integer not null default 0,
  retried integer not null default 0,
  dead integer not null default 0,
  lost integer not null default 0,
  error text check (error is null or char_length(error) <= 300)
);
create index job_drain_run_finished_idx on rush.job_drain_run (finished_at desc);
alter table rush.job_drain_state enable row level security;
alter table rush.job_drain_state force row level security;
alter table rush.job_drain_run enable row level security;
alter table rush.job_drain_run force row level security;
revoke all on table rush.job_drain_state, rush.job_drain_run from public, anon, authenticated, service_role;

-- One call per drain. The state row is the heartbeat (every drain, even an idle
-- one); the run table keeps only drains that did work or failed. The same call
-- trims finished work once a day so the queue does not grow without bound.
create function rush.job_drain_record(
  p_started_at timestamptz,
  p_claimed integer default 0,
  p_done integer default 0,
  p_retried integer default 0,
  p_dead integer default 0,
  p_lost integer default 0,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pruned timestamptz;
begin
  update rush.job_drain_state
  set last_run_at = now(),
      last_success_at = case when p_error is null then now() else last_success_at end,
      last_error = case when p_error is null then null else left(p_error, 300) end
  where singleton
  returning last_pruned_at into v_pruned;
  if coalesce(p_claimed, 0) > 0 or p_error is not null then
    insert into rush.job_drain_run (started_at, claimed, done, retried, dead, lost, error)
    values (coalesce(p_started_at, now()), coalesce(p_claimed, 0), coalesce(p_done, 0), coalesce(p_retried, 0),
            coalesce(p_dead, 0), coalesce(p_lost, 0), left(p_error, 300));
  end if;
  if v_pruned is null or v_pruned < now() - interval '1 day' then
    delete from rush.job where status = 'DONE' and finished_at < now() - interval '30 days';
    -- A DEAD job's payload can hold recipient addresses and message text. After 30
    -- days keep the row (id, kind, attempts, timestamps, a redacted error summary,
    -- and the ids a mail job needs to be re-queued from its ledger row) and drop the
    -- rest. A scrubbed board message or reminder can no longer be retried.
    update rush.job
    set payload = jsonb_build_object('scrubbed', true)
        || case when payload ? 'cycle_id' then jsonb_build_object('cycle_id', payload -> 'cycle_id') else '{}'::jsonb end
        || case when payload ? 'notification_id' then jsonb_build_object('notification_id', payload -> 'notification_id') else '{}'::jsonb end,
        last_error = rush.job_error_summary(last_error)
    where status = 'DEAD' and finished_at < now() - interval '30 days' and not (payload ? 'scrubbed');
    -- Command receipts only exist to replay a retry. Nothing replays after 30 days.
    delete from rush.command_receipts where created_at < now() - interval '30 days';
    delete from rush.job_drain_run where finished_at < now() - interval '14 days';
    update rush.job_drain_state set last_pruned_at = now() where singleton;
  end if;
end;
$$;

drop function rush.job_health(interval);
create function rush.job_health(p_grace interval default interval '2 minutes')
returns table (
  queued bigint, running bigint, overdue bigint, dead bigint, oldest_overdue_age interval,
  last_drain_at timestamptz, last_success_at timestamptz, last_drain_error text,
  last_success_age interval
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (coalesce(auth.role(), '') = 'service_role' or rush.authz_has_any('MANAGE_CYCLE')) then
    raise exception 'board access required' using errcode = '42501';
  end if;
  -- A signed-in caller counts jobs of the cycles they hold MANAGE_CYCLE in, plus
  -- cycle-less jobs only when they are a current Owner (the same scope as
  -- job_dead_list and cmd_job_retry). The service role sees everything.
  return query
  with scope as (
    select j.* from rush.job j
    where coalesce(auth.role(), '') = 'service_role'
      or (j.payload ->> 'cycle_id' is not null and rush.authz_has('MANAGE_CYCLE', j.payload ->> 'cycle_id'))
      or (j.payload ->> 'cycle_id' is null and rush.is_current_owner())
  )
  select
    count(*) filter (where j.status = 'QUEUED'),
    count(*) filter (where j.status = 'RUNNING'),
    count(*) filter (where (j.status = 'QUEUED' and j.run_at < now() - p_grace)
                       or (j.status = 'RUNNING' and j.lease_until < now())),
    count(*) filter (where j.status = 'DEAD'),
    now() - min(case when j.status = 'QUEUED' and j.run_at < now() - p_grace then j.run_at
                     when j.status = 'RUNNING' and j.lease_until < now() then j.lease_until end),
    (select s.last_run_at from rush.job_drain_state s where s.singleton),
    (select s.last_success_at from rush.job_drain_state s where s.singleton),
    (select s.last_error from rush.job_drain_state s where s.singleton),
    (select now() - s.last_success_at from rush.job_drain_state s where s.singleton)
  from scope j;
end;
$$;

-- DEAD jobs the caller may act on: jobs of a cycle they hold MANAGE_CYCLE in, and
-- cycle-less jobs (contact form, check-in thanks, reminders) for current Owners only.
-- Payloads are never returned; the error is a redacted one-line summary.
create function rush.job_dead_list(p_limit integer default 50)
returns table (
  id uuid, kind text, cycle_id text, attempts integer, max_attempts integer,
  error_summary text, created_at timestamptz, finished_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_service boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if not (v_service or rush.authz_has_any('MANAGE_CYCLE')) then
    raise exception 'board access required' using errcode = '42501';
  end if;
  return query
  select j.id, j.kind, j.payload->>'cycle_id', j.attempts, j.max_attempts,
         rush.job_error_summary(j.last_error), j.created_at, j.finished_at
  from rush.job j
  where j.status = 'DEAD'
    and (v_service
      or (j.payload->>'cycle_id' is not null and rush.authz_has('MANAGE_CYCLE', j.payload->>'cycle_id'))
      or (j.payload->>'cycle_id' is null and rush.is_current_owner()))
  order by j.finished_at desc nulls last, j.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- Retry a DEAD job. A job tied to a cycle needs MANAGE_CYCLE in that cycle (Board
-- or Owner, what the notification retry already required). A job with no cycle
-- needs a CURRENT Owner (rush.is_current_owner: not an Owner of a closed cycle). Forbidden and missing look
-- the same.
create function rush.cmd_job_retry(p_command_id uuid, p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb;
  v_job rush.job%rowtype;
  v_cycle text;
  v_event bigint;
  v_result jsonb;
begin
  v_replay := rush.kernel_begin(p_command_id, 'job.retry', rush.kernel_input_hash(jsonb_build_array(p_job_id)));
  if v_replay is not null then return v_replay; end if;

  select * into v_job from rush.job where id = p_job_id for update;
  v_cycle := v_job.payload->>'cycle_id';
  if v_job.id is null
     or (v_cycle is not null and not rush.authz_has('MANAGE_CYCLE', v_cycle))
     or (v_cycle is null and not rush.is_current_owner()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_job.status <> 'DEAD' then
    raise exception 'Only failed jobs can be retried.' using errcode = 'P0001';
  end if;
  if not rush.job_requeue(v_job.id) then
    raise exception 'This job is too old to retry: its data was removed.' using errcode = 'P0001';
  end if;
  v_event := rush.kernel_emit(p_command_id, 'job.retry', 'job', v_job.id::text, 'job.retried',
    jsonb_build_object('kind', v_job.kind, 'attempts', v_job.attempts,
                       'error', rush.job_error_category(v_job.last_error)),
    v_cycle);
  v_result := jsonb_build_object('jobId', v_job.id, 'status', 'QUEUED');
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- The old notification retry keeps its name and authority, and now requeues the
-- job behind the ledger row instead of flipping a status the worker re-reads.
create or replace function rush.retry_notification(target_notification_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item rush.notification_outbox%rowtype;
  v_job rush.job%rowtype;
begin
  select * into item from rush.notification_outbox where id = target_notification_id for update;
  if item.id is null then raise exception 'notification missing' using errcode = 'P0002'; end if;
  if rush.actor_id() is null or not rush.has_cycle_role(item.cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  if item.status = 'SENT' then raise exception 'notification already sent' using errcode = '55000'; end if;

  select * into v_job from rush.job where idempotency_key = item.idempotency_key for update;
  if v_job.id is null then
    perform rush.job_enqueue(rush.mail_job_kind(item.template_key),
      jsonb_build_object('notification_id', item.id, 'cycle_id', item.cycle_id),
      now(), item.idempotency_key, 8, null);
    update rush.notification_outbox set status = 'PENDING', next_attempt_at = now() where id = item.id;
  elsif v_job.status = 'DEAD' then
    perform rush.job_requeue(v_job.id);
  end if;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), item.cycle_id, 'NOTIFICATION_RETRY_REQUESTED', 'Notification', item.id,
          jsonb_build_object('attemptCount', item.attempt_count));
end;
$$;

-- Backfill: rows still owed an email when this migration lands get a job. A row
-- left in PROCESSING by an exhausted claim is released back to PENDING.
update rush.notification_outbox
set status = 'PENDING', next_attempt_at = greatest(next_attempt_at, now())
where status = 'PROCESSING';
select rush.job_enqueue(
  rush.mail_job_kind(o.template_key),
  jsonb_build_object('notification_id', o.id, 'cycle_id', o.cycle_id),
  greatest(o.next_attempt_at, now()), o.idempotency_key, 8, null)
from rush.notification_outbox o
where o.status = 'PENDING';

-- ----------------------------------------------------------------- rate limits
-- Adds the 'board-message' bucket (cmd_send_board_message). Same function and the
-- same behavior for every other bucket; only the two CASE tables gain a row.
create or replace function rush.check_rate_limit(p_bucket text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
  v_max int;
  v_window_seconds int;
  v_prefix text := split_part(p_bucket, ':', 1);
begin
  v_max := case v_prefix
    when 'login' then 10
    when 'login-email' then 10
    when 'signup' then 5
    when 'forgot-password' then 5
    when 'forgot-password-email' then 5
    when 'apply' then 10
    when 'apply-ip' then 500
    when 'apply-draft' then 1200
    when 'apply-draft-ip' then 60000
    when 'resume-upload' then 15
    when 'resume-finalize' then 30
    when 'headshot-upload' then 15
    when 'interest' then 10
    when 'link-visit' then 120
    when 'site-event' then 900
    when 'board-message' then 10
    else 5
  end;
  v_window_seconds := case v_prefix
    when 'login' then 900
    when 'login-email' then 900
    when 'signup' then 3600
    when 'forgot-password' then 3600
    when 'forgot-password-email' then 3600
    when 'apply' then 3600
    when 'apply-ip' then 3600
    when 'apply-draft' then 3600
    when 'apply-draft-ip' then 3600
    when 'resume-upload' then 900
    when 'resume-finalize' then 900
    when 'headshot-upload' then 900
    when 'interest' then 3600
    when 'link-visit' then 3600
    when 'site-event' then 3600
    when 'board-message' then 3600
    else 300
  end;

  insert into rush.rate_limits (bucket, count, window_start)
  values (p_bucket, 1, now())
  on conflict (bucket) do update
    set count = case when rush.rate_limits.window_start < now() - (v_window_seconds || ' seconds')::interval
                 then 1 else rush.rate_limits.count + 1 end,
        window_start = case when rush.rate_limits.window_start < now() - (v_window_seconds || ' seconds')::interval
                        then now() else rush.rate_limits.window_start end
  returning count into v_count;
  return v_count <= v_max;
end;
$$;


-- ------------------------------------------------------ board message (bulk)
alter table rush.messages add column source_job_id uuid unique;

create function rush.cmd_send_board_message(
  p_command_id uuid,
  p_cycle_id text,
  p_statuses text[],
  p_subject text,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb;
  v_subject text := trim(coalesce(p_subject, ''));
  v_body text := trim(coalesce(p_body, ''));
  v_count integer := 0;
  v_ids text[];
  v_id text;
  v_event bigint;
  v_result jsonb;
begin
  v_replay := rush.kernel_begin(p_command_id, 'board.message.send', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_statuses, p_subject, p_body)));
  if v_replay is not null then return v_replay; end if;
  if p_cycle_id is null or not rush.authz_has('RECRUITMENT_OPERATIONS', p_cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(array_length(p_statuses, 1), 0) = 0 then
    raise exception 'pick at least one pipeline status' using errcode = '22023';
  end if;
  -- The same allowlist as the route (PIPELINE_STATUSES in src/lib/workflow.ts): every
  -- application status except DRAFT. A draft was never submitted and must not be mailed.
  if exists (
    select 1 from unnest(p_statuses) s
    where s is null or s not in ('SUBMITTED', 'NEEDS_INFO', 'ELIGIBLE', 'INVITED', 'GROUP_CASE', 'IN_PROCESS',
                                 'FINAL_REVIEW', 'OFFERED', 'WAITLISTED', 'REJECTED', 'WITHDRAWN')
  ) then
    raise exception 'unknown pipeline status' using errcode = '22023';
  end if;
  if v_subject = '' or char_length(v_subject) > 200 then
    raise exception 'a subject of up to 200 characters is required' using errcode = '22023';
  end if;
  if v_body = '' or char_length(v_body) > 5000 then
    raise exception 'a message of up to 5000 characters is required' using errcode = '22023';
  end if;

  -- At most ten bulk sends an hour per person, whatever route they came by.
  if not rush.check_rate_limit('board-message:' || rush.actor_id()::text) then
    raise exception 'You have sent several bulk messages recently. Wait a while and try again.'
      using errcode = 'P0001', hint = 'RATE_LIMITED';
  end if;

  select array_agg(a.id order by a.id) into v_ids
  from rush.applications a
  where a.cycle_id = p_cycle_id and a.status::text = any (p_statuses);
  if coalesce(array_length(v_ids, 1), 0) > 300 then
    raise exception 'More than 300 recipients matched. Narrow the selection.' using errcode = 'P0001';
  end if;

  v_event := rush.kernel_emit(p_command_id, 'board.message.send', 'cycle', p_cycle_id, 'board_message.queued',
    jsonb_build_object('recipients', coalesce(array_length(v_ids, 1), 0), 'statuses', to_jsonb(p_statuses)),
    p_cycle_id);
  foreach v_id in array coalesce(v_ids, '{}'::text[]) loop
    perform rush.job_enqueue('mail.board_message',
      jsonb_build_object('application_id', v_id, 'cycle_id', p_cycle_id, 'subject', v_subject, 'body', v_body),
      now(), 'board-message:' || p_command_id || ':' || v_id, 8, v_event);
    v_count := v_count + 1;
  end loop;

  v_result := jsonb_build_object('queued', v_count);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- Recipient lookup and history row for the board-message handler.
create function rush.message_mail_context(p_application_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', p.name, 'contact', p.contact, 'cycleId', a.cycle_id)
  from rush.applications a join rush.pnms p on p.id = a.pnm_id
  where a.id = p_application_id;
$$;

create function rush.message_record_sent(p_job_id uuid, p_application_id text, p_kind text, p_recipient text, p_subject text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into rush.messages (cycle_id, application_id, recipient, subject, kind, delivered, source_job_id)
  select a.cycle_id, a.id, trim(p_recipient), trim(p_subject), trim(p_kind), true, p_job_id
  from rush.applications a where a.id = p_application_id
  on conflict (source_job_id) do nothing;
$$;

-- ------------------------------------------------------------------ reminders
-- The claim row and the job commit together, so a reminder is either owed and
-- queued or not claimed at all. A failed send retries as a job (and DEAD stays
-- visible) instead of releasing the claim for tomorrow's cron.
create function rush.enqueue_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_claimed text;
  v_count integer := 0;
begin
  for r in select * from jsonb_array_elements(coalesce(rush.pending_reminders(), '[]'::jsonb)) loop
    insert into rush.reminders_sent (kind, subject_id, recipient_id)
    values (r->>'kind', r->>'subjectId', (r->>'recipientId')::uuid)
    on conflict on constraint reminders_sent_kind_subject_id_recipient_id_key do nothing
    returning id into v_claimed;
    if v_claimed is null then continue; end if;
    perform rush.job_enqueue('mail.reminder',
      jsonb_build_object('kind', r->>'kind', 'email', r->>'email', 'name', r->>'name',
                         'detail', r->>'detail', 'due_at', r->>'dueAt'),
      now(), 'reminder:' || (r->>'kind') || ':' || (r->>'subjectId') || ':' || (r->>'recipientId'), 8, null);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- --------------------------------------------------------- submit application
-- One implementation of the whole submit, replacing v2 -> reliable -> submit_application
-- for the revision, window and receipt rules. rush.submit_application (revoked from
-- every role) still does the row writes and the allowlist/ownership checks.

create function rush.application_receipt_enqueue(p_application_id text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into rush.notification_outbox(cycle_id, application_id, recipient, template_key, template_version, idempotency_key)
  select a.cycle_id, a.id, p.contact, 'APPLICATION_RECEIVED', 1, 'application-received:' || a.id
  from rush.applications a join rush.pnms p on p.id = a.pnm_id
  where a.id = p_application_id
  on conflict (idempotency_key) do nothing;
$$;

create function rush.cmd_submit_application(
  p_command_id uuid,
  p_expected_revision uuid,
  p_cycle_id text,
  p_applicant_name text,
  p_applicant_contact text,
  p_preferred_name text default null,
  p_phone text default null,
  p_class_year text default null,
  p_major text default null,
  p_linkedin_url text default null,
  p_resume_storage_path text default null,
  p_answers jsonb default '{}'::jsonb,
  p_consent boolean default true,
  p_uniqname text default null,
  p_college text default null,
  p_grad_term text default null,
  p_accessibility_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := rush.actor_id();
  v_replay jsonb;
  v_existing rush.applications%rowtype;
  v_result jsonb;
  v_application text;
  v_event bigint;
begin
  if v_actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  v_replay := rush.kernel_begin(p_command_id, 'application.submit', rush.kernel_input_hash(jsonb_build_array(p_expected_revision, p_cycle_id, p_applicant_name, p_applicant_contact, p_preferred_name, p_phone, p_class_year, p_major, p_linkedin_url, p_resume_storage_path, p_answers, p_consent, p_uniqname, p_college, p_grad_term, p_accessibility_notes)));
  if v_replay is not null then return v_replay; end if;
  if p_cycle_id is null then raise exception 'draft precondition required' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended('application-draft:' || v_actor::text, 0));
  select a.* into v_existing
  from rush.applications a join rush.pnms p on p.id = a.pnm_id
  where p.auth_user_id = v_actor and a.cycle_id = p_cycle_id
  for update of a;
  if found then
    -- A committed submission wins over retry preconditions: a lost acknowledgement
    -- must never duplicate the submission or its receipt job.
    if v_existing.submitted_at is not null and v_existing.status not in ('DRAFT', 'NEEDS_INFO') then
      v_result := jsonb_build_object('applicationId', v_existing.id, 'submittedNow', false);
      perform rush.kernel_finish(p_command_id, v_result);
      return v_result;
    end if;
    if v_existing.draft_revision is distinct from p_expected_revision then
      raise exception 'draft revision conflict' using errcode = '40001',
        detail = jsonb_build_object('kind', 'conflict', 'draft', rush.application_draft())::text;
    end if;
  elsif p_expected_revision is not null then
    raise exception 'draft revision conflict' using errcode = '40001',
      detail = jsonb_build_object('kind', 'conflict', 'draft', null)::text;
  end if;

  if not exists (select 1 from rush.rush_cycles c where c.id = p_cycle_id
    and c.status = 'OPEN' and (c.opens_at is null or c.opens_at <= now())
    and (c.closes_at is null or c.closes_at >= now())) then
    raise exception 'applications are not open' using errcode = '55000';
  end if;

  v_result := rush.submit_application(p_applicant_name, p_applicant_contact, p_preferred_name,
    p_phone, p_class_year, p_major, p_linkedin_url, p_resume_storage_path, p_answers, p_consent,
    p_uniqname, p_college, p_grad_term, p_accessibility_notes);
  v_application := v_result->>'applicationId';
  if not exists (select 1 from rush.applications a where a.id = v_application and a.cycle_id = p_cycle_id) then
    raise exception 'application cycle changed' using errcode = '55000';
  end if;

  if coalesce((v_result->>'submittedNow')::boolean, false) then
    v_event := rush.kernel_emit(p_command_id, 'application.submit', 'application', v_application,
      'application.submitted', jsonb_build_object('cycleId', p_cycle_id), p_cycle_id);
    perform rush.application_receipt_enqueue(v_application);
    update rush.job set source_event_id = v_event
    where idempotency_key = 'application-received:' || v_application and source_event_id is null;
  end if;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- Same signature as before, so every caller keeps working. A conflict still comes
-- back as a value for these callers.
create or replace function rush.submit_application_v2(
  expected_revision uuid,
  cycle_id text,
  applicant_name text,
  applicant_contact text,
  preferred_name text default null,
  phone text default null,
  class_year text default null,
  major text default null,
  linkedin_url text default null,
  resume_storage_path text default null,
  answers jsonb default '{}'::jsonb,
  consent boolean default true,
  uniqname text default null,
  college text default null,
  grad_term text default null,
  accessibility_notes text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_detail text;
begin
  begin
    return rush.cmd_submit_application(gen_random_uuid(), expected_revision, cycle_id, applicant_name,
      applicant_contact, preferred_name, phone, class_year, major, linkedin_url, resume_storage_path,
      answers, consent, uniqname, college, grad_term, accessibility_notes);
  exception when sqlstate '40001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    return v_detail::jsonb;
  end;
end;
$$;

-- Internal wrapper kept for fixtures: inner write plus the receipt, no revision rule.
create or replace function rush.submit_application_reliable(
  applicant_name text,
  applicant_contact text,
  preferred_name text default null,
  phone text default null,
  class_year text default null,
  major text default null,
  linkedin_url text default null,
  resume_storage_path text default null,
  answers jsonb default '{}'::jsonb,
  consent boolean default true,
  uniqname text default null,
  college text default null,
  grad_term text default null,
  accessibility_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  result := rush.submit_application(
    applicant_name, applicant_contact, preferred_name, phone, class_year,
    major, linkedin_url, resume_storage_path, answers, consent, uniqname,
    college, grad_term, accessibility_notes);
  if coalesce((result->>'submittedNow')::boolean, false) then
    perform rush.application_receipt_enqueue(result->>'applicationId');
  end if;
  return result;
end;
$$;

-- --------------------------------------------------------------- drain cadence
-- pg_cron calls rush.job_drain_ping every minute. The ping reads its target from
-- Supabase Vault and does nothing until an operator stores both secrets, so
-- applying this migration changes nothing in production. Setup:
-- docs/runbooks/job-drain-schedule.md.
do $extensions$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net unavailable (%), job drain scheduling stays off', sqlerrm;
end;
$extensions$;

create function rush.job_drain_ping()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return 'unavailable';
  end if;
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'job_drain_url' limit 1;
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s where s.name = 'job_drain_secret' limit 1;
  if coalesce(trim(v_url), '') = '' or coalesce(trim(v_secret), '') = '' then
    return 'unconfigured';
  end if;
  if v_url !~ '^https://[^/]+' and v_url !~ '^http://(localhost|127\.0\.0\.1|host\.docker\.internal)(:[0-9]+)?(/|$)' then
    return 'invalid_url';
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000);
  return 'sent';
end;
$$;

do $cron$
begin
  if to_regnamespace('cron') is null then
    begin
      create extension if not exists pg_cron;
    exception when others then
      raise notice 'pg_cron unavailable (%), job drain schedule not created', sqlerrm;
    end;
  end if;
  if to_regnamespace('cron') is not null then
    begin
      perform cron.schedule('rush-job-drain', '* * * * *', 'select rush.job_drain_ping()');
    exception when others then
      raise notice 'could not schedule rush-job-drain (%)', sqlerrm;
    end;
  end if;
end;
$cron$;

-- --------------------------------------------------------------------- grants
revoke all on function rush.mail_job_kind(text) from public, anon, authenticated;
revoke all on function rush.job_error_category(text) from public, anon, authenticated;
revoke all on function rush.job_error_summary(text) from public, anon, authenticated;
revoke all on function rush.notification_outbox_enqueue() from public, anon, authenticated;
revoke all on function rush.job_mirror_notification() from public, anon, authenticated;
revoke all on function rush.notification_mail_context(text) from public, anon, authenticated;
revoke all on function rush.notification_record_sent(text, text) from public, anon, authenticated;
revoke all on function rush.job_dead(uuid, text, uuid) from public, anon, authenticated;
revoke all on function rush.job_requeue(uuid) from public, anon, authenticated;
revoke all on function rush.job_drain_record(timestamptz, integer, integer, integer, integer, integer, text) from public, anon, authenticated;
revoke all on function rush.job_health(interval) from public, anon;
revoke all on function rush.job_dead_list(integer) from public, anon;
revoke all on function rush.cmd_job_retry(uuid, uuid) from public, anon;
revoke all on function rush.cmd_send_board_message(uuid, text, text[], text, text) from public, anon;
revoke all on function rush.message_mail_context(text) from public, anon, authenticated;
revoke all on function rush.message_record_sent(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function rush.enqueue_reminders() from public, anon, authenticated;
revoke all on function rush.application_receipt_enqueue(text) from public, anon, authenticated;
revoke all on function rush.cmd_submit_application(uuid, uuid, text, text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text) from public, anon;
revoke all on function rush.job_drain_ping() from public, anon, authenticated, service_role;
revoke all on function rush.submit_application_reliable(text,text,text,text,text,text,text,text,jsonb,boolean,text,text,text,text) from public, anon, authenticated, service_role;

grant execute on function rush.notification_mail_context(text) to service_role;
grant execute on function rush.notification_record_sent(text, text) to service_role;
grant execute on function rush.job_dead(uuid, text, uuid) to service_role;
grant execute on function rush.job_drain_record(timestamptz, integer, integer, integer, integer, integer, text) to service_role;
grant execute on function rush.message_mail_context(text) to service_role;
grant execute on function rush.message_record_sent(uuid, text, text, text, text) to service_role;
grant execute on function rush.enqueue_reminders() to service_role;
grant execute on function rush.job_health(interval) to authenticated, service_role;
grant execute on function rush.job_dead_list(integer) to authenticated, service_role;
grant execute on function rush.cmd_job_retry(uuid, uuid) to authenticated;
grant execute on function rush.cmd_send_board_message(uuid, text, text[], text, text) to authenticated;
grant execute on function rush.cmd_submit_application(uuid, uuid, text, text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text) to authenticated, service_role;
