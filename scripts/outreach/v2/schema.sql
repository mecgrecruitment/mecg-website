-- Run once as the owner of a dedicated private PostgreSQL database.
-- This schema is intentionally outside the public site migration chain.
begin;
create schema mecg_outreach;
revoke all on schema mecg_outreach from public;
set local search_path=mecg_outreach,pg_catalog;
create role mecg_outreach_web nologin nosuperuser nocreatedb nocreaterole nobypassrls;
create role mecg_outreach_worker nologin nosuperuser nocreatedb nocreaterole nobypassrls;
grant usage on schema mecg_outreach to mecg_outreach_web,mecg_outreach_worker;
alter default privileges in schema mecg_outreach revoke execute on functions from public;

create table users(
  id uuid primary key, display_name text not null, email_digest text not null unique,
  role text not null check(role in ('admin','vp','pm')), active boolean not null default true,
  approver boolean not null default false, principal boolean not null default false,
  check(not (approver or principal) or role='admin'),
  views jsonb not null default '[]', revision integer not null default 1
);

-- RLS reads the membership row, never a role claimed in a browser request.
create function actor() returns uuid language sql stable set search_path=pg_catalog as $$
  select nullif(current_setting('mecg.actor',true),'')::uuid
$$;
create function actor_role() returns text language sql stable security definer set search_path=pg_catalog as $$
  select role from mecg_outreach.users where id=mecg_outreach.actor() and active
$$;
create function is_approver() returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select exists(select 1 from mecg_outreach.users where id=mecg_outreach.actor() and approver and active)
$$;
-- Any board member on the outreach team (admin or VP) may approve an automatic
-- email. Releases and registers still need the designated approver.
create function can_approve() returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(mecg_outreach.actor_role() in ('admin','vp'),false)
$$;
create function is_principal() returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select exists(select 1 from mecg_outreach.users where id=mecg_outreach.actor() and principal and active)
$$;
revoke all on all functions in schema mecg_outreach from public;
grant execute on all functions in schema mecg_outreach to mecg_outreach_web,mecg_outreach_worker;

create table settings (
  id boolean primary key default true check(id), revision integer not null default 1,
  policy jsonb not null,sender jsonb,
  -- Weekdays with no sends. Keep in step with the Apollo schedule's holidays.
  holidays date[] not null default '{2027-01-18}',
  frozen boolean not null default true, kill_requested_at timestamptz,
  kill_confirmed_at timestamptz, sync_requested_at timestamptz,
  spot_check jsonb, release jsonb, provider_manifest jsonb,
  register_summary jsonb,register_confirmation jsonb,
  updated_at timestamptz not null default now()
);
create table companies(
  mecg_id text primary key, name text not null, domain text not null unique,parent_domain text not null unique,
  aliases text[] not null default '{}',origin text not null check(origin in ('manual','import','synthetic','engine')),
  retain_until date not null, research jsonb not null, choices jsonb not null, provenance jsonb, locks text[] not null default '{}',
  stage text not null default 'Review' check(stage in ('Review','Approved','Enrolled','Paused','Replied','Bounced','Opted out','Call booked','Scoped','Won','Lost','Cut','Closed')),
  version integer not null default 1, reason text not null default '', apollo_account_id text,apollo_org jsonb,
  created_by uuid references users, created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), responded_at timestamptz, handled_at timestamptz,
  check(jsonb_typeof(research)='object' and jsonb_typeof(choices)='object'),
  -- Set by the owner (ops.ts move). Without it a company is never emailed automatically.
  automatic_at timestamptz,
  -- The one address the owner approved for this list. Another contact blocks it.
  automatic_address text check(automatic_address=lower(trim(automatic_address))),
  -- The VP whose name is in this company's email and PDF.
  automatic_signer uuid references users
);
create index assignment on companies((choices->>'pm'));
create index by_stage on companies(stage,updated_at);
create unique index unique_apollo_account on companies(apollo_account_id) where apollo_account_id is not null;
create table contacts(
  id uuid primary key default gen_random_uuid(), mecg_id text not null references companies on delete cascade,
  address text not null check(address=lower(trim(address))), person jsonb not null,
  apollo_contact_id text unique, apollo_status jsonb not null default '{}',closed_at timestamptz,
  created_at timestamptz not null default now(), unique(id,mecg_id)
);
create unique index unique_address on contacts(lower(address));
create unique index one_current_contact on contacts(mecg_id) where closed_at is null;
-- Owner-imported domain fingerprints, never a list of confidential names.
-- Active/past clients persist when a newer conversation snapshot replaces one.
create table company_register(
  digest text not null check(digest ~ '^[0-9a-f]{64}$'),
  kind text not null check(kind in ('client','conversation','campaign')),
  primary key(digest,kind)
);
create table suppression(
  digest text primary key,kind text not null check(kind in ('address','parent','domain')),
  reason text not null,created_at timestamptz not null default now()
);
create table projects(
  mecg_id text primary key references companies on delete cascade,details jsonb not null
);
create table notes(
  id uuid primary key default gen_random_uuid(),mecg_id text not null references companies on delete cascade,
  author uuid not null references users,body text not null,mentions uuid[] not null default '{}',removed boolean not null default false,
  created_at timestamptz not null default now()
);
create table case_library(
  id text primary key, definition jsonb not null,source_revision text not null
);
-- Images shared by every packet, stored once.
create table packet_parts(digest text primary key check(digest ~ '^[0-9a-f]{64}$'), contents bytea not null);
create table packets_sent(
  id uuid primary key default gen_random_uuid(),mecg_id text not null references companies on delete cascade,
  manifest jsonb not null, pdf bytea not null check(octet_length(pdf) between 100 and 10485760),
  digest text not null, uploaded_by uuid references users,sent_at timestamptz,created_at timestamptz not null default now(),
  -- Null when pdf holds the whole file. See packet_bytes().
  layout jsonb,
  unique(mecg_id,digest),unique(id,mecg_id)
);
create table files(
  id uuid primary key default gen_random_uuid(),mecg_id text not null references companies on delete cascade,
  name text not null, media text not null, contents bytea not null check(octet_length(contents) between 1 and 2097152),
  author uuid not null references users,created_at timestamptz not null default now(),removed boolean not null default false
);
create table previews(
  id uuid primary key default gen_random_uuid(),mecg_id text not null references companies on delete cascade,
  actor_id uuid not null references users,revision integer not null,digest text not null,packet_id uuid not null,
  reviewed_at timestamptz not null default now(),foreign key(packet_id,mecg_id) references packets_sent(id,mecg_id) on delete cascade
);
create table approvals(
  id uuid primary key default gen_random_uuid(),mecg_id text not null references companies on delete cascade,
  actor_id uuid not null references users,actor_name text not null, receipt uuid not null unique references previews on delete cascade,
  digest text not null,revision integer not null,snapshot jsonb not null,
  created_at timestamptz not null default now(),revoked_at timestamptz,revocation_reason text
);
create unique index one_approval on approvals(mecg_id) where revoked_at is null;
create table enrollments(
  id uuid primary key default gen_random_uuid(),mecg_id text not null references companies on delete cascade,
  contact_id uuid not null,sequence_id text not null, approval_id uuid not null references approvals on delete cascade,
  status text not null check(status in ('reserved','uncertain','active','paused','finished','failed','stopped')),
  step integer not null default 0, next_at timestamptz, out_of_office boolean not null default false, provider_id text,
  -- The day the daily plan chose for email 1; the follow-up is a week later.
  planned_day date,
  snapshot jsonb not null default '{}',created_at timestamptz not null default now(),
  foreign key(contact_id,mecg_id) references contacts(id,mecg_id) on delete cascade,
  unique(contact_id,sequence_id)
);
create unique index one_live_enrollment on enrollments(mecg_id) where status in ('reserved','uncertain','active','paused');
create index enrollments_by_day on enrollments(planned_day) where planned_day is not null;
-- Email 1 links the approved packet. Only a hash of the link token is kept.
-- A link serves bytes only while its approval is live and every digest matches.
create table packet_links(
  token_hash text primary key check(token_hash ~ '^[0-9a-f]{64}$'),
  approval_id uuid not null unique references approvals on delete cascade,
  packet_id uuid not null references packets_sent on delete cascade,
  digest text not null check(digest ~ '^[0-9a-f]{64}$'),
  revoked_at timestamptz, created_at timestamptz not null default now()
);
create table activities(
  id text primary key,mecg_id text not null references companies on delete cascade,contact_id uuid,
  kind text not null, occurred_at timestamptz, seen_at timestamptz not null default now(),
  data jsonb not null,foreign key(contact_id,mecg_id) references contacts(id,mecg_id) on delete cascade
);
create index timeline on activities(mecg_id,occurred_at desc);
create table audit_log(
  id bigint generated always as identity primary key,mecg_id text, actor_id uuid references users,actor_name text not null,
  action text not null, before_value jsonb, after_value jsonb, revision integer,created_at timestamptz not null default now()
);
create index audit_company on audit_log(mecg_id,id desc);
create table jobs(
  id uuid primary key default gen_random_uuid(),mecg_id text references companies on delete cascade,
  kind text not null check(kind in ('enroll','stage','kill','stop','holiday','enrich','sync','suppress')),
  dedupe_key text unique not null, payload jsonb not null default '{}', state text not null default 'pending'
    check(state in ('pending','leased','done','uncertain','cancelled','failed')),
  attempts integer not null default 0,available_at timestamptz not null default now(),leased_at timestamptz,
  created_at timestamptz not null default now(),problem text
);
create index pending_jobs on jobs(state,available_at);
create table sync_runs(
  id uuid primary key default gen_random_uuid(),started_at timestamptz not null default now(), finished_at timestamptz,
  mode text not null,status text not null default 'running',pulled integer not null default 0,pushed integer not null default 0,
  failed integer not null default 0, credits jsonb, problem text
);
-- Cron lanes take a row lease by conditional upsert, which works through a
-- transaction pooler, unlike a session advisory lock.
create table cron_leases(
  name text primary key check(name ~ '^[a-z]{1,20}$'), holder uuid not null, until timestamptz not null
);
-- The shared hourly Apollo request allowance across serverless invocations.
create table apollo_requests(
  hour timestamptz primary key check(date_trunc('hour',hour)=hour), count integer not null check(count>=0)
);
create table alerts(
  id uuid primary key default gen_random_uuid(),mecg_id text references companies on delete cascade,
  audience text not null, event_key text not null unique, kind text not null,
  created_at timestamptz not null default now(), sent_at timestamptz, acknowledged_at timestamptz
);
create table provider_evidence(
  test text primary key,manifest text not null,artifact_digest text not null,checked_at timestamptz not null,expires_at timestamptz not null,
  check(test ~ '^T([1-9]|1[0-9]|2[0-5])$'),check(expires_at>checked_at)
);

-- API access is possible only through non-owner logins. There are no
-- migrations, grants, or policies in the website's public/rush schemas.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname='mecg_outreach' loop
    execute format('alter table %I enable row level security',t);
    execute format('create policy worker_scope on %I to mecg_outreach_worker using(true) with check(true)',t);
    if t not in ('suppression','provider_evidence','jobs','cron_leases','apollo_requests') then
      execute format('create policy workspace_read on %I for select to mecg_outreach_web using(mecg_outreach.actor_role() is not null)',t);
    end if;
  end loop;
  foreach t in array array['companies','contacts','projects','packets_sent','packet_parts','approvals'] loop
    execute format('create policy leaders_write on %I for all to mecg_outreach_web using(mecg_outreach.actor_role() in (''admin'',''vp'')) with check(mecg_outreach.actor_role() in (''admin'',''vp''))',t);
  end loop;
end $$;
-- An approval is insert-only for the designated approver. Leaders can
-- invalidate it through a limited column grant but cannot change its content.
drop policy leaders_write on approvals;
create policy approve on approvals for insert to mecg_outreach_web with check (can_approve() and actor_id=actor());
create policy invalidate on approvals for update to mecg_outreach_web using (actor_role() in ('admin','vp') and revoked_at is null) with check (revoked_at is not null);
create policy record_review on previews for insert to mecg_outreach_web with check (can_approve() and actor_id=actor());
-- The approver records a link with an approval; leaders revoke it with one.
create policy add_link on packet_links for insert to mecg_outreach_web with check (can_approve());
create policy reuse_link on packet_links for update to mecg_outreach_web using (actor_role() in ('admin','vp')) with check (actor_role() in ('admin','vp'));
create policy pm_create on companies for insert to mecg_outreach_web with check(actor_role()='pm' and origin='manual' and created_by=actor() and choices->>'pm'=actor()::text and stage='Review');
create policy pm_edit on companies for update to mecg_outreach_web using(actor_role()='pm' and choices->>'pm'=actor()::text) with check(choices->>'pm'=actor()::text);
create function assigned(company text) returns boolean language sql stable security invoker set search_path=pg_catalog as $$
  select exists(select 1 from mecg_outreach.companies where mecg_id=company and (mecg_outreach.actor_role() in ('vp','admin') or choices->>'pm'=mecg_outreach.actor()::text))
$$;
revoke all on function assigned(text) from public;
grant execute on function assigned(text) to mecg_outreach_web;
create policy pm_contact on contacts for insert to mecg_outreach_web with check(assigned(mecg_id) and person->>'status'='unverified' and apollo_contact_id is null);
create policy assigned_project on projects for all to mecg_outreach_web using(assigned(mecg_id)) with check(assigned(mecg_id));
create policy assigned_notes on notes for all to mecg_outreach_web using(assigned(mecg_id) and author=actor()) with check(assigned(mecg_id) and author=actor());
create policy assigned_files on files for all to mecg_outreach_web using(assigned(mecg_id) and author=actor()) with check(assigned(mecg_id) and author=actor());
create policy admin_controls on settings for update to mecg_outreach_web using(actor_role()='admin');
create policy user_admin on users for insert to mecg_outreach_web with check(actor_role()='admin' and not approver and not principal);
create policy user_edit on users for update to mecg_outreach_web using(actor_role()='admin' or id=actor());
create policy add_log on audit_log for insert to mecg_outreach_web with check(actor_id=actor() and actor_role() is not null);
create policy see_blocks on suppression for select to mecg_outreach_web using(actor_role() is not null);
create policy add_block on suppression for insert to mecg_outreach_web with check(actor_role() in ('admin','vp'));
create policy see_evidence on provider_evidence for select to mecg_outreach_web using(actor_role() is not null);
create policy see_jobs on jobs for select to mecg_outreach_web using(actor_role() is not null);
create policy add_job on jobs for insert to mecg_outreach_web with check(actor_role()='admin' or (kind in ('stage','stop','suppress') and actor_role()='vp') or (kind='stage' and assigned(mecg_id)));
create policy add_alert on alerts for insert to mecg_outreach_web with check(actor_role() is not null);

grant select on all tables in schema mecg_outreach to mecg_outreach_web,mecg_outreach_worker;
grant usage,select on all sequences in schema mecg_outreach to mecg_outreach_web,mecg_outreach_worker;
grant insert on users,companies,contacts,projects,packets_sent,packet_parts,files,notes,previews,approvals,suppression,audit_log,jobs,alerts,packet_links to mecg_outreach_web;
grant update(views,revision,display_name,role,active,email_digest) on users to mecg_outreach_web;
grant update(revision,policy,sender,holidays,frozen,kill_requested_at,kill_confirmed_at,sync_requested_at,spot_check,release,register_confirmation,updated_at) on settings to mecg_outreach_web;
grant update(research,choices,locks,stage,reason,version,updated_at,handled_at,name) on companies to mecg_outreach_web;
grant update(approval_id,revoked_at,created_at) on packet_links to mecg_outreach_web;
grant update(details) on projects to mecg_outreach_web;
grant update(removed) on files,notes to mecg_outreach_web;
grant update(closed_at) on contacts to mecg_outreach_web;
grant update(revoked_at,revocation_reason) on approvals to mecg_outreach_web;
grant insert,update on companies,contacts,enrollments,activities,jobs,sync_runs,alerts,packets_sent,cron_leases,apollo_requests to mecg_outreach_worker;
grant update(revoked_at) on packet_links to mecg_outreach_worker;
grant insert on suppression,audit_log to mecg_outreach_worker;
grant update(revoked_at,revocation_reason) on approvals to mecg_outreach_worker;
grant update(frozen,kill_requested_at,kill_confirmed_at,sync_requested_at,updated_at) on settings to mecg_outreach_worker;

-- A worker can request a stop even if the enrolling write timed out. It can
-- never re-enable dispatch, clear a request or sign a release. A new stop
-- invalidates the release in the same transaction, even under concurrent load.
create function protect_dispatch() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  if current_user='mecg_outreach_web' and new.register_confirmation is distinct from old.register_confirmation
    and not mecg_outreach.is_approver() then
    raise exception 'Only the designated approver can accept a client register';
  end if;
  if current_user='mecg_outreach_worker' then
    if (old.frozen and not new.frozen) or
       (old.kill_requested_at is not null and new.kill_requested_at is null) then
      raise exception 'A worker cannot restart dispatch';
    end if;
    if new.kill_requested_at is distinct from old.kill_requested_at
       or (old.kill_confirmed_at is not null and new.kill_confirmed_at is null) then
      new.frozen:=true;
      new.kill_confirmed_at:=null;
      new.release:=null;
      new.revision:=old.revision+1;
    end if;
  end if;
  return new;
end $$;
create trigger dispatch_guard before update on settings for each row execute function protect_dispatch();
revoke all on function protect_dispatch() from public;
-- Defend column boundaries even when a client issues SQL without the UI.
create function validate_user_edit() returns trigger language plpgsql set search_path=pg_catalog,mecg_outreach as $$
begin
  if (old.approver or old.principal or actor_role() is distinct from 'admin') and
     (to_jsonb(old)-'views'-'revision') is distinct from (to_jsonb(new)-'views'-'revision') then
    raise exception 'Only an owner can rotate a protected identity';
  end if;
  if old.id<>actor() and old.views is distinct from new.views then raise exception 'Views are private'; end if;
  return new;
end $$;
create trigger user_guard before update on users for each row execute function validate_user_edit();
create function validate_pm_changes() returns trigger language plpgsql set search_path=pg_catalog,mecg_outreach as $$
begin
  if actor_role()='pm' and tg_op='UPDATE' then
    if (to_jsonb(old)-'version'-'updated_at'-'handled_at'-'stage') is distinct from
       (to_jsonb(new)-'version'-'updated_at'-'handled_at'-'stage') or
       (new.stage<>old.stage and (new.stage not in ('Call booked','Scoped','Won','Lost') or old.stage not in ('Replied','Call booked','Scoped','Won','Lost'))) then
      raise exception 'Only project progress is editable';
    end if;
  end if;
  if actor_role()='pm' and tg_op='INSERT' and (new.choices->>'personalAuthor'<>'' or
    new.choices->>'override' is not null or new.apollo_account_id is not null or
    new.research->>'judgment'<>'unreviewed') then raise exception 'New leads require review';end if;
  if new.stage='Approved' and (tg_op='INSERT' or old.stage<>'Approved') and not can_approve() then
    raise exception 'Only a board member can approve';
  end if;
  if new.stage='Approved' and (tg_op='INSERT' or old.stage<>'Approved') and not exists
    (select 1 from approvals where mecg_id=new.mecg_id and revoked_at is null and actor_id=actor()) then
    raise exception 'Missing signed approval';
  end if;
  return new;
end $$;
create trigger company_guard before insert or update on companies for each row execute function validate_pm_changes();
revoke all on function validate_user_edit(), validate_pm_changes() from public;
-- Only a dedicated maintenance operation may purge expired records. Suppression
-- fingerprints survive deletion; requests cannot contain live enrollments.
create function erase_expired() returns bigint language plpgsql security definer set search_path=pg_catalog,mecg_outreach as $$
declare ids text[];
begin
  select array_agg(c.mecg_id) into ids from companies c where c.retain_until<=current_date
    and not exists(select 1 from enrollments e where e.mecg_id=c.mecg_id and e.status in ('reserved','uncertain','active','paused'));
  delete from audit_log where mecg_id=any(ids);
  delete from companies where mecg_id=any(ids);
  return coalesce(cardinality(ids),0);
end $$;
revoke all on function erase_expired() from public;
grant execute on function erase_expired() to mecg_outreach_worker;
-- A packet's exact file. Images shared by every company's copy are stored once
-- in packet_parts; layout lists each shared digest or how many bytes to take
-- from pdf. A missing part changes the hash, so the callers refuse the file.
create function packet_bytes(packet uuid) returns bytea language sql stable set search_path=pg_catalog as $$
  select case when p.layout is null then p.pdf else (
    select string_agg(case when jsonb_typeof(s.step)='number' then substring(p.pdf from s.at+1 for (s.step #>> '{}')::int)
        else (select contents from mecg_outreach.packet_parts where digest=s.step #>> '{}') end,''::bytea order by s.ord)
    from (select step,ord,coalesce(sum(case when jsonb_typeof(step)='number' then (step #>> '{}')::int else 0 end)
        over(order by ord rows between unbounded preceding and 1 preceding),0)::int as at
      from jsonb_array_elements(p.layout) with ordinality x(step,ord)) s) end
  from mecg_outreach.packets_sent p where p.id=packet
$$;
revoke all on function packet_bytes(uuid) from public;
grant execute on function packet_bytes(uuid) to mecg_outreach_web,mecg_outreach_worker;
-- The public packet route's only read. It returns bytes for a live link of a
-- live approval and the digests the route compares against the bytes.
create function packet_for_link(hashed text) returns table(pdf bytea,link_digest text,stored_digest text,approved_digest text)
language sql stable security definer set search_path=pg_catalog as $$
  select mecg_outreach.packet_bytes(p.id),l.digest,p.digest,a.snapshot->'pdf'->>'digest'
  from mecg_outreach.packet_links l
  join mecg_outreach.approvals a on a.id=l.approval_id and a.revoked_at is null
  join mecg_outreach.packets_sent p on p.id=l.packet_id and p.mecg_id=a.mecg_id
  where l.token_hash=hashed and l.revoked_at is null
$$;
revoke all on function packet_for_link(text) from public;
grant execute on function packet_for_link(text) to mecg_outreach_web;
-- One row per company a VP emails from their own mailbox. The website never
-- sends: it records who approved which exact text and when each email went out.
create table if not exists hand_sends(
  mecg_id text primary key references companies on delete cascade,
  sender_id uuid not null references users,
  sender_title text not null,
  first_batch boolean not null default false,
  first_name text not null default '',
  full_name text not null default '',
  person_title text not null default '',
  address text not null default '' check(address=lower(trim(address))),
  note text not null default '',
  hold boolean not null default false,
  approved_at timestamptz,
  approved jsonb,
  sent_1_at timestamptz,
  sent_2_at timestamptz,
  sent_3_at timestamptz,
  outcome text check(outcome in ('replied','declined')),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  -- Set by the owner to hand this company to the automatic list.
  moved_at timestamptz,
  check((approved_at is null)=(approved is null)),
  check(approved_at is null or (address<>'' and first_name<>'' and not hold)),
  check(sent_1_at is null or approved_at is not null),
  check(sent_2_at is null or sent_1_at is not null),
  check(sent_3_at is null or sent_2_at is not null)
);
create unique index if not exists hand_address on hand_sends(address) where address<>'';
create index if not exists hand_by_sender on hand_sends(sender_id);
alter table hand_sends enable row level security;
drop policy if exists worker_scope on hand_sends;
create policy worker_scope on hand_sends to mecg_outreach_worker using(true) with check(true);
drop policy if exists workspace_read on hand_sends;
create policy workspace_read on hand_sends for select to mecg_outreach_web using(actor_role() is not null);
drop policy if exists hand_edit on hand_sends;
create policy hand_edit on hand_sends for update to mecg_outreach_web
  using(actor_role() in ('admin','vp')) with check(actor_role() in ('admin','vp'));
revoke all on hand_sends from public;
grant select on hand_sends to mecg_outreach_web,mecg_outreach_worker;
grant update(first_name,full_name,person_title,address,note,hold,approved_at,approved,sent_1_at,sent_2_at,sent_3_at,outcome,version,updated_at)
  on hand_sends to mecg_outreach_web;
-- The worker may add and assign rows. It can never approve or record a send.
grant insert(mecg_id,sender_id,sender_title,first_batch,first_name,full_name,person_title,address,note,hold)
  on hand_sends to mecg_outreach_worker;
grant update(first_name,full_name,person_title,address,hold,version,updated_at) on hand_sends to mecg_outreach_worker;
create or replace function guard_hand_send() returns trigger language plpgsql set search_path=pg_catalog,mecg_outreach as $$
begin
  -- The worker may fill in a missing recipient or add a hold, nothing else.
  if current_user='mecg_outreach_worker' and
     (old.approved_at is not null or (old.address<>'' and new.address<>old.address) or (old.hold and not new.hold)) then
    raise exception 'This recipient was already set by a person';
  end if;
  if current_user<>'mecg_outreach_web' then return new; end if;
  if new.version<>old.version+1 then raise exception 'This email was updated elsewhere'; end if;
  if (new.approved_at,new.approved,new.sent_1_at,new.sent_2_at,new.sent_3_at,new.outcome)
     is distinct from (old.approved_at,old.approved,old.sent_1_at,old.sent_2_at,old.sent_3_at,old.outcome)
     and old.sender_id is distinct from actor() then
    raise exception 'Only the assigned sender can approve or record this email';
  end if;
  if old.approved_at is not null and new.approved_at is not null and
     (new.approved_at,new.approved,new.address,new.first_name,new.full_name,new.person_title)
     is distinct from (old.approved_at,old.approved,old.address,old.first_name,old.full_name,old.person_title) then
    raise exception 'Withdraw the approval before changing this email';
  end if;
  if ((new.approved_at is not null and old.approved_at is null) or (new.sent_1_at is not null and old.sent_1_at is null)
      or (new.sent_2_at is not null and old.sent_2_at is null) or (new.sent_3_at is not null and old.sent_3_at is null))
     and not exists(select 1 from companies where mecg_id=new.mecg_id and stage='Review') then
    raise exception 'This company is closed to hand emails';
  end if;
  if new.approved_at is not null and old.approved_at is null then
    if not is_approver() then raise exception 'Only an approver can approve'; end if;
    if new.moved_at is not null then raise exception 'This company moved to the automatic list'; end if;
    perform 1 from companies where mecg_id=new.mecg_id for update;
    if exists(select 1 from approvals where mecg_id=new.mecg_id and revoked_at is null) then
      raise exception 'This company is already approved for automated sending';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists hand_send_guard on hand_sends;
create trigger hand_send_guard before update on hand_sends for each row execute function guard_hand_send();
revoke all on function guard_hand_send() from public;
-- One list owns each company. While it is on a VP's list it can never enter the
-- automated sequence, whoever approves first. The row lock settles a tie.
create or replace function block_double_send() returns trigger language plpgsql security definer set search_path=pg_catalog,mecg_outreach as $$
begin
  perform 1 from companies where mecg_id=new.mecg_id for update;
  if exists(select 1 from companies where mecg_id=new.mecg_id and (automatic_at is null or automatic_signer is null)) then
    raise exception 'This company is not on the automatic list';
  end if;
  if not exists(select 1 from companies c join contacts t on t.mecg_id=c.mecg_id and t.closed_at is null
      where c.mecg_id=new.mecg_id and lower(t.address)=c.automatic_address) then
    raise exception 'The contact is not the one approved for the automatic list';
  end if;
  if exists(select 1 from hand_sends where mecg_id=new.mecg_id and (moved_at is null or approved_at is not null or hold)) then
    raise exception 'This company is being emailed by hand';
  end if;
  return new;
end $$;
drop trigger if exists no_double_send on approvals;
create trigger no_double_send before insert on approvals for each row execute function block_double_send();
revoke all on function block_double_send() from public;
-- Up to three people at one company, each with their own approval and sends.
-- Everyone at a company has the same sender. Existing rows are person 1.
alter table hand_sends add column if not exists slot smallint not null default 1;
-- What this person's email offers, when it differs from the company's own:
-- {"service", "caseIds", "packet"}. Set by the loader, never by the website.
alter table hand_sends add column if not exists pitch jsonb;
do $$ begin
  if not exists(select 1 from pg_constraint where conname='hand_slot' and conrelid='hand_sends'::regclass) then
    alter table hand_sends add constraint hand_slot check(slot between 1 and 3);
    alter table hand_sends add constraint hand_pitch check(pitch is null or jsonb_typeof(pitch)='object');
    alter table hand_sends drop constraint hand_sends_pkey;
    alter table hand_sends add primary key(mecg_id,slot);
  end if;
end $$;
grant insert(slot,pitch),update(pitch) on hand_sends to mecg_outreach_worker;
create or replace function guard_hand_people() returns trigger language plpgsql set search_path=pg_catalog,mecg_outreach as $$
declare last_day date; today date:=(now() at time zone 'America/Detroit')::date;
begin
  if tg_op='INSERT' then
    if new.slot>1 and not exists(select 1 from hand_sends where mecg_id=new.mecg_id and slot=1 and sender_id=new.sender_id) then
      raise exception 'Everyone at a company needs the same sender';
    end if;
    return new;
  end if;
  -- Leave three weekdays between first emails to people at one company. The
  -- page also skips holidays.
  if new.sent_1_at is not null and old.sent_1_at is null then
    select max((sent_1_at at time zone 'America/Detroit')::date) into last_day
      from hand_sends where mecg_id=new.mecg_id and slot<>new.slot;
    if last_day is not null and
       (select count(*) from generate_series(last_day+1,today,interval '1 day') d where extract(isodow from d)<6)<3 then
      raise exception 'Leave three business days between people at one company';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists hand_people_guard on hand_sends;
create trigger hand_people_guard before insert or update on hand_sends for each row execute function guard_hand_people();
revoke all on function guard_hand_people() from public;
commit;
