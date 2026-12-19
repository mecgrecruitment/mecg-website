-- Kernel (clean-slate step 2): immutable event log, command receipts, a leased
-- job queue and a capability table with authz_* predicates. Additive: nothing
-- calls these yet. Objects live in `rush` (the only exposed schema) with
-- kernel_/authz_/job_ prefixes. Cycle and resource ids are text, as elsewhere.

-- ---------------------------------------------------------------- event log

create table rush.event_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default clock_timestamp(),
  -- Deliberately no FK: ON DELETE SET NULL would try to UPDATE an immutable row.
  actor_id uuid,
  command_id uuid,
  command text check (command is null or char_length(command) between 1 and 120),
  aggregate_type text not null check (char_length(aggregate_type) between 1 and 80),
  aggregate_id text not null check (char_length(aggregate_id) between 1 and 200),
  cycle_id text,
  event_type text not null check (char_length(event_type) between 1 and 120),
  -- Data-minimized: ids, state names and counts only. No free text, no PII.
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 8192),
  request_id text check (request_id is null or char_length(request_id) <= 100)
);
create index event_log_aggregate_idx on rush.event_log (aggregate_type, aggregate_id, occurred_at);
create index event_log_command_idx on rush.event_log (command_id) where command_id is not null;
create index event_log_cycle_idx on rush.event_log (cycle_id, occurred_at desc) where cycle_id is not null;

create function rush.kernel_prevent_event_log_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'event_log is append-only' using errcode = '42501';
end;
$$;
create trigger event_log_append_only
before update or delete on rush.event_log
for each row execute function rush.kernel_prevent_event_log_change();
create trigger event_log_no_truncate
before truncate on rush.event_log
for each statement execute function rush.kernel_prevent_event_log_change();

alter table rush.event_log enable row level security;
alter table rush.event_log force row level security;
revoke all on table rush.event_log from public, anon, authenticated, service_role;
grant select on table rush.event_log to authenticated, service_role;
grant insert on table rush.event_log to service_role;

-- Who may read an event follows who may read the object it describes. Decision,
-- offer and Hash-room events (event types decision.*, offer.*, hash.*, or an
-- aggregate of those kinds) are readable only by the roles that can read
-- rush.decisions (PANEL, OWNER of the cycle), and never by someone recused from
-- the applicant the event is about. Every other cycle event stays readable by the
-- Board and Owner. A BOARD-only member therefore sees no decision events, and a
-- recused Owner sees none for the applicant they stepped back from.
create function rush.event_is_restricted(p_aggregate_type text, p_event_type text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_aggregate_type in ('decision', 'offer', 'hash', 'ballot', 'hash_vote')
      or p_event_type ~ '^(decision|offer|hash)\.';
$$;

-- The applicant an event is about, when it names one: an application aggregate,
-- or an applicationId in the (ids-only) event data.
create function rush.event_application_id(p_aggregate_type text, p_aggregate_id text, p_data jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_aggregate_type = 'application' then p_aggregate_id else p_data ->> 'applicationId' end;
$$;
revoke all on function rush.event_is_restricted(text, text) from public, anon;
revoke all on function rush.event_application_id(text, text, jsonb) from public, anon;
grant execute on function rush.event_is_restricted(text, text) to authenticated, service_role;
grant execute on function rush.event_application_id(text, text, jsonb) to authenticated, service_role;

create policy event_log_read_board on rush.event_log for select to authenticated
using (
  not rush.event_is_restricted(aggregate_type, event_type)
  and cycle_id in (select rush.actor_cycles_with_role(array['BOARD', 'OWNER']::rush.member_role[]))
);
create policy event_log_read_decisions on rush.event_log for select to authenticated
using (
  rush.event_is_restricted(aggregate_type, event_type)
  and cycle_id in (select rush.actor_cycles_with_role(array['PANEL', 'OWNER']::rush.member_role[]))
  and not coalesce(rush.event_application_id(aggregate_type, aggregate_id, data)
        in (select rush.actor_conflicted_application_ids()), false)
);

-- ---------------------------------------------------------- command receipts

create table rush.command_receipts (
  actor_id uuid not null references rush.profiles (id) on delete cascade,
  command_id uuid not null,
  command text not null check (char_length(command) between 1 and 120),
  result jsonb not null default '{}'::jsonb,
  -- Hash of the command's input. A repeat of the same command id with a different
  -- input is refused instead of replaying the first result.
  input_hash text check (input_hash is null or char_length(input_hash) = 64),
  created_at timestamptz not null default now(),
  primary key (actor_id, command_id)
);
alter table rush.command_receipts enable row level security;
alter table rush.command_receipts force row level security;
revoke all on table rush.command_receipts from public, anon, authenticated;

-- Hash of a command's input, taken by each cmd_* function over its own arguments
-- (everything except the command id).
create function rush.kernel_input_hash(p_input jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(p_input, 'null'::jsonb)::text, 'UTF8')), 'hex');
$$;

-- Returns null when the command is new (a receipt is reserved in the caller's
-- transaction). Returns the stored result when the same actor repeats the same
-- command id. A concurrent duplicate blocks on the unique key until the first
-- transaction ends, then replays its result; if the first rolls back, it runs.
-- When both the stored receipt and this call carry an input hash and they differ,
-- the id is being reused for a different request: 22023, nothing replayed.
create function rush.kernel_begin(p_command_id uuid, p_command text, p_input_hash text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := rush.actor_id();
  v_inserted integer;
  v_existing record;
begin
  if v_actor is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_command_id is null or p_command is null or char_length(p_command) not between 1 and 120 then
    raise exception 'command id and name are required' using errcode = '22023';
  end if;

  insert into rush.command_receipts (actor_id, command_id, command, input_hash)
  values (v_actor, p_command_id, p_command, p_input_hash)
  on conflict (actor_id, command_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    return null;
  end if;

  select r.command, r.result, r.input_hash into v_existing
  from rush.command_receipts r
  where r.actor_id = v_actor and r.command_id = p_command_id;
  if v_existing.command <> p_command then
    raise exception 'command id already used for a different command' using errcode = '22023';
  end if;
  if v_existing.input_hash is not null and p_input_hash is not null and v_existing.input_hash <> p_input_hash then
    raise exception 'idempotency key reused with a different request' using errcode = '22023';
  end if;
  return v_existing.result;
end;
$$;

create function rush.kernel_finish(p_command_id uuid, p_result jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := rush.actor_id();
begin
  if v_actor is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  update rush.command_receipts
  set result = coalesce(p_result, '{}'::jsonb)
  where actor_id = v_actor and command_id = p_command_id;
  if not found then
    raise exception 'command was not started' using errcode = '55000';
  end if;
end;
$$;

-- Appends one event and returns its id. The actor comes from the session, never
-- from an argument. Jobs running as the service role record a null actor.
create function rush.kernel_emit(
  p_command_id uuid,
  p_command text,
  p_aggregate_type text,
  p_aggregate_id text,
  p_event_type text,
  p_data jsonb default '{}'::jsonb,
  p_cycle_id text default null,
  p_request_id text default null
)
returns bigint
language sql
security definer
set search_path = ''
as $$
  insert into rush.event_log
    (actor_id, command_id, command, aggregate_type, aggregate_id, cycle_id, event_type, data, request_id)
  values
    (rush.actor_id(), p_command_id, p_command, p_aggregate_type, p_aggregate_id, p_cycle_id, p_event_type,
     coalesce(p_data, '{}'::jsonb), p_request_id)
  returning id;
$$;

-- ---------------------------------------------------------------------- jobs

create type rush.job_status as enum ('QUEUED', 'RUNNING', 'DONE', 'DEAD');

create table rush.job (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (char_length(kind) between 1 and 80),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  run_at timestamptz not null default now(),
  status rush.job_status not null default 'QUEUED',
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 25),
  lease_until timestamptz,
  lease_token uuid,
  last_error text check (last_error is null or char_length(last_error) <= 2000),
  idempotency_key text unique check (idempotency_key is null or char_length(idempotency_key) between 1 and 200),
  source_event_id bigint references rush.event_log (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  check ((status = 'RUNNING') = (lease_until is not null))
);
create index job_claimable_idx on rush.job (run_at) where status = 'QUEUED';
create index job_leased_idx on rush.job (lease_until) where status = 'RUNNING';
create index job_dead_idx on rush.job (updated_at desc) where status = 'DEAD';
create trigger job_set_updated_at before update on rush.job
for each row execute function rush.set_updated_at();

alter table rush.job enable row level security;
alter table rush.job force row level security;
revoke all on table rush.job from public, anon, authenticated;

create function rush.job_enqueue(
  p_kind text,
  p_payload jsonb default '{}'::jsonb,
  p_run_at timestamptz default null,
  p_idempotency_key text default null,
  p_max_attempts integer default 5,
  p_source_event_id bigint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into rush.job (kind, payload, run_at, idempotency_key, max_attempts, source_event_id)
  values (p_kind, coalesce(p_payload, '{}'::jsonb), coalesce(p_run_at, now()), p_idempotency_key, p_max_attempts, p_source_event_id)
  on conflict (idempotency_key) do nothing
  returning id into v_id;
  if v_id is null then
    select j.id into v_id from rush.job j where j.idempotency_key = p_idempotency_key;
  end if;
  return v_id;
end;
$$;

-- Leases up to p_limit due jobs. Expired leases are reclaimed; a job whose lease
-- expired on its final attempt moves to DEAD instead of being retried forever.
-- Each claim increments attempts and issues a fresh lease_token that the worker
-- passes back to job_complete / job_fail so a stale worker cannot finish a job
-- that was reclaimed.
create function rush.job_claim(
  p_kind_filter text[] default null,
  p_limit integer default 10,
  p_lease_seconds integer default 60
)
returns setof rush.job
language plpgsql
security definer
set search_path = ''
as $$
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

  return query
  with picked as (
    select j.id from rush.job j
    where ((j.status = 'QUEUED' and j.run_at <= now())
        or (j.status = 'RUNNING' and j.lease_until < now() and j.attempts < j.max_attempts))
      and (p_kind_filter is null or j.kind = any (p_kind_filter))
    order by j.run_at, j.created_at, j.id
    limit p_limit
    for update skip locked
  )
  update rush.job j
  set status = 'RUNNING', attempts = j.attempts + 1,
      lease_until = now() + make_interval(secs => p_lease_seconds),
      lease_token = gen_random_uuid()
  from picked p where j.id = p.id
  returning j.*;
end;
$$;

create function rush.job_complete(p_job_id uuid, p_lease_token uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update rush.job
  set status = 'DONE', lease_until = null, lease_token = null, finished_at = now(), last_error = null
  where id = p_job_id and status = 'RUNNING'
    and (p_lease_token is null or lease_token = p_lease_token);
  return found;
end;
$$;

-- Records a failure. Retries (back to QUEUED after p_retry_after) until
-- max_attempts is spent, then DEAD.
create function rush.job_fail(
  p_job_id uuid,
  p_error text,
  p_retry_after interval default interval '1 minute',
  p_lease_token uuid default null
)
returns rush.job_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status rush.job_status;
begin
  update rush.job j
  set status = case when j.attempts >= j.max_attempts then 'DEAD'::rush.job_status else 'QUEUED'::rush.job_status end,
      run_at = case when j.attempts >= j.max_attempts then j.run_at else now() + coalesce(p_retry_after, interval '1 minute') end,
      lease_until = null, lease_token = null,
      finished_at = case when j.attempts >= j.max_attempts then now() else null end,
      last_error = left(coalesce(p_error, 'unknown error'), 2000)
  where j.id = p_job_id and j.status = 'RUNNING'
    and (p_lease_token is null or j.lease_token = p_lease_token)
  returning j.status into v_status;
  return v_status;
end;
$$;

-- Counts for the Board health view. Overdue = due more than p_grace ago and not
-- yet running, or leased and past its lease. Callable by the service role or by
-- anyone holding MANAGE_CYCLE on any cycle (Board, Owner).
create function rush.job_health(p_grace interval default interval '2 minutes')
returns table (queued bigint, running bigint, overdue bigint, dead bigint, oldest_overdue_age interval)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (coalesce(auth.role(), '') = 'service_role' or rush.authz_has_any('MANAGE_CYCLE')) then
    raise exception 'board access required' using errcode = '42501';
  end if;
  return query
  select
    count(*) filter (where j.status = 'QUEUED'),
    count(*) filter (where j.status = 'RUNNING'),
    count(*) filter (where (j.status = 'QUEUED' and j.run_at < now() - p_grace)
                       or (j.status = 'RUNNING' and j.lease_until < now())),
    count(*) filter (where j.status = 'DEAD'),
    now() - min(case when j.status = 'QUEUED' and j.run_at < now() - p_grace then j.run_at
                     when j.status = 'RUNNING' and j.lease_until < now() then j.lease_until end)
  from rush.job j;
end;
$$;

-- ------------------------------------------------------------ authorization

create table rush.authz_capability (
  role rush.member_role not null,
  capability text not null check (capability ~ '^[A-Z][A-Z_]*$'),
  -- Mirrors the Recruitment Committee rule: no access once the cycle has closed.
  blocked_when_cycle_closed boolean not null default false,
  primary key (role, capability)
);
alter table rush.authz_capability enable row level security;
alter table rush.authz_capability force row level security;
revoke all on table rush.authz_capability from public, anon, authenticated;
grant select on table rush.authz_capability to authenticated;
create policy authz_capability_read on rush.authz_capability for select to authenticated using (true);

-- Mirrors ROLE_PERMISSIONS in src/lib/authorization.ts exactly.
insert into rush.authz_capability (role, capability, blocked_when_cycle_closed) values
  ('MEMBER', 'WORKSPACE_ACCESS', false),
  ('BOARD', 'WORKSPACE_ACCESS', false),
  ('BOARD', 'RECRUITMENT_OPERATIONS', false),
  ('BOARD', 'MANAGE_CYCLE', false),
  ('BOARD', 'EXPORT', false),
  ('PANEL', 'WORKSPACE_ACCESS', false),
  ('PANEL', 'HASH_PANEL_ACCESS', false),
  ('PANEL', 'DECIDE', false),
  ('PANEL', 'RELEASE', false),
  ('OWNER', 'WORKSPACE_ACCESS', false),
  ('OWNER', 'RECRUITMENT_OPERATIONS', false),
  ('OWNER', 'MANAGE_CYCLE', false),
  ('OWNER', 'MANAGE_MEMBERSHIPS', false),
  ('OWNER', 'HASH_PANEL_ACCESS', false),
  ('OWNER', 'DECIDE', false),
  ('OWNER', 'RELEASE', false),
  ('OWNER', 'EXPORT', false),
  ('RECRUITMENT_COMMITTEE', 'WORKSPACE_ACCESS', true),
  ('RECRUITMENT_COMMITTEE', 'RECRUITMENT_OPERATIONS', true);

create function rush.authz_has(p_capability text, p_cycle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from rush.memberships m
    join rush.profiles p on p.id = m.user_id
    join rush.rush_cycles c on c.id = m.cycle_id
    join rush.authz_capability k on k.role = m.role and k.capability = p_capability
    where m.user_id = rush.actor_id()
      and m.cycle_id = p_cycle
      and m.active
      and p.active
      and not (k.blocked_when_cycle_closed and c.status in ('CLOSED', 'ARCHIVED'))
  );
$$;

-- Any-cycle variant, for org-level tools such as job health. What "Board" means
-- org-wide is a pending Board decision (PROPOSAL section 7); this is the
-- budget-style "any cycle" reading.
create function rush.authz_has_any(p_capability text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from rush.memberships m
    join rush.profiles p on p.id = m.user_id
    join rush.rush_cycles c on c.id = m.cycle_id
    join rush.authz_capability k on k.role = m.role and k.capability = p_capability
    where m.user_id = rush.actor_id()
      and m.active
      and p.active
      and not (k.blocked_when_cycle_closed and c.status in ('CLOSED', 'ARCHIVED'))
  );
$$;

-- Derives the cycle from the resource row, never from the caller, then checks the
-- capability there. Returns the cycle id. Unknown kinds, missing rows and denial
-- all raise 42501 so the error does not reveal which resources exist.
create function rush.authz_require(p_capability text, p_resource_kind text, p_resource_id text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cycle text;
begin
  case lower(coalesce(p_resource_kind, ''))
    when 'cycle' then
      select c.id into v_cycle from rush.rush_cycles c where c.id = p_resource_id;
    when 'application' then
      select a.cycle_id into v_cycle from rush.applications a where a.id = p_resource_id;
    when 'round' then
      select r.cycle_id into v_cycle from rush.rounds r where r.id = p_resource_id;
    when 'event' then
      select e.cycle_id into v_cycle from rush.events e where e.id = p_resource_id;
    else
      raise exception 'forbidden' using errcode = '42501';
  end case;
  if v_cycle is null or not rush.authz_has(p_capability, v_cycle) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v_cycle;
end;
$$;

create function rush.my_capabilities(p_cycle text)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct k.capability order by k.capability), '{}'::text[])
  from rush.memberships m
  join rush.profiles p on p.id = m.user_id
  join rush.rush_cycles c on c.id = m.cycle_id
  join rush.authz_capability k on k.role = m.role
  where m.user_id = rush.actor_id()
    and m.cycle_id = p_cycle
    and m.active
    and p.active
    and not (k.blocked_when_cycle_closed and c.status in ('CLOSED', 'ARCHIVED'));
$$;

-- --------------------------------------------------------------------- grants
-- Kernel write primitives run inside definer commands; the service role may call
-- them directly. Signed-in users reach them only through cmd_* functions.

revoke all on function rush.kernel_prevent_event_log_change() from public, anon, authenticated;
revoke all on function rush.kernel_begin(uuid, text, text) from public, anon, authenticated;
revoke all on function rush.kernel_input_hash(jsonb) from public, anon, authenticated;
revoke all on function rush.kernel_finish(uuid, jsonb) from public, anon, authenticated;
revoke all on function rush.kernel_emit(uuid, text, text, text, text, jsonb, text, text) from public, anon, authenticated;
revoke all on function rush.job_enqueue(text, jsonb, timestamptz, text, integer, bigint) from public, anon, authenticated;
revoke all on function rush.job_claim(text[], integer, integer) from public, anon, authenticated;
revoke all on function rush.job_complete(uuid, uuid) from public, anon, authenticated;
revoke all on function rush.job_fail(uuid, text, interval, uuid) from public, anon, authenticated;
grant execute on function rush.kernel_begin(uuid, text, text) to service_role;
grant execute on function rush.kernel_finish(uuid, jsonb) to service_role;
grant execute on function rush.kernel_emit(uuid, text, text, text, text, jsonb, text, text) to service_role;
grant execute on function rush.job_enqueue(text, jsonb, timestamptz, text, integer, bigint) to service_role;
grant execute on function rush.job_claim(text[], integer, integer) to service_role;
grant execute on function rush.job_complete(uuid, uuid) to service_role;
grant execute on function rush.job_fail(uuid, text, interval, uuid) to service_role;

revoke all on function rush.job_health(interval) from public, anon;
revoke all on function rush.authz_has(text, text) from public, anon;
revoke all on function rush.authz_has_any(text) from public, anon;
revoke all on function rush.authz_require(text, text, text) from public, anon;
revoke all on function rush.my_capabilities(text) from public, anon;
grant execute on function rush.job_health(interval) to authenticated, service_role;
grant execute on function rush.authz_has(text, text) to authenticated, service_role;
grant execute on function rush.authz_has_any(text) to authenticated, service_role;
grant execute on function rush.authz_require(text, text, text) to authenticated, service_role;
grant execute on function rush.my_capabilities(text) to authenticated, service_role;
grant usage on type rush.job_status to authenticated, service_role;
