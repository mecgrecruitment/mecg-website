-- Upgrade an already-provisioned mecg_outreach database to the cron flow:
-- one automatic email, a linked packet, the rolling daily plan and Vercel
-- cron lanes. schema.sql already contains the result for a new database.
--
-- Run as the schema owner while enrollment is paused. It refuses to run while
-- an email is mid-flight in the removed send lanes, because their state would
-- be lost. Re-binding the new one-step Apollo sequence afterwards revokes
-- every pending approval (ops.ts bind), so approvals signed against the old
-- three-step copy cannot send.
begin;
set local search_path=mecg_outreach,pg_catalog;

-- The table checks are nested so a second run never names a dropped table.
do $$
begin
  if not (select frozen from settings where id) then
    raise exception 'Pause enrollment before migrating';
  end if;
  if to_regclass('mecg_outreach.dispatches') is not null then
    if exists(select 1 from dispatches where state in ('requested','sending')) then
      raise exception 'Settle every requested or sending email 1 before migrating';
    end if;
  end if;
  if to_regclass('mecg_outreach.follow_ups') is not null then
    if exists(select 1 from follow_ups where state in ('requested','sending')) then
      raise exception 'Settle every requested or sending follow-up before migrating';
    end if;
  end if;
end $$;

-- The click-to-send and return-to-work lanes. History stays in audit_log.
drop trigger if exists clear_queue on settings;
drop function if exists clear_send_queue();
drop trigger if exists send_guard on dispatches;
drop function if exists guard_send();
drop trigger if exists follow_up_guard on follow_ups;
drop function if exists guard_follow_up();
drop table if exists follow_ups;
drop table if exists dispatches;
drop table if exists confirmations;

-- Fixed winter dates give way to a holiday list. Dropping the columns also
-- drops their column grants.
alter table settings
  drop column if exists wave,
  drop column if exists follow_up_day,
  drop column if exists return_offset,
  add column if not exists holidays date[] not null default '{}';
grant update(holidays) on settings to mecg_outreach_web;

-- The plan's day for email 1. Legacy enrollments get the day they were made.
alter table enrollments add column if not exists planned_day date;
update enrollments set planned_day=(created_at at time zone 'America/New_York')::date where planned_day is null;
create index if not exists enrollments_by_day on enrollments(planned_day) where planned_day is not null;

-- Any board member on the outreach team (admin or VP) may approve an automatic
-- email. Releases and registers still need the designated approver.
create or replace function can_approve() returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(mecg_outreach.actor_role() in ('admin','vp'),false)
$$;
revoke all on function can_approve() from public;
grant execute on function can_approve() to mecg_outreach_web,mecg_outreach_worker;
drop policy if exists approve on approvals;
drop policy if exists record_review on previews;
create policy approve on approvals for insert to mecg_outreach_web with check (can_approve() and actor_id=actor());
create policy record_review on previews for insert to mecg_outreach_web with check (can_approve() and actor_id=actor());
create or replace function validate_pm_changes() returns trigger language plpgsql set search_path=pg_catalog,mecg_outreach as $$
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

-- One list owns each company. Everything already on a VP's list stays there
-- until the owner moves it (ops.ts move).
alter table hand_sends add column if not exists moved_at timestamptz;
alter table companies add column if not exists automatic_at timestamptz;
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
create or replace function block_double_send() returns trigger language plpgsql security definer set search_path=pg_catalog,mecg_outreach as $$
begin
  perform 1 from companies where mecg_id=new.mecg_id for update;
  if exists(select 1 from companies where mecg_id=new.mecg_id and automatic_at is null) then
    raise exception 'This company is not on the automatic list';
  end if;
  if exists(select 1 from hand_sends where mecg_id=new.mecg_id and (moved_at is null or approved_at is not null or hold)) then
    raise exception 'This company is being emailed by hand';
  end if;
  return new;
end $$;

create table if not exists packet_links(
  token_hash text primary key check(token_hash ~ '^[0-9a-f]{64}$'),
  approval_id uuid not null unique references approvals on delete cascade,
  packet_id uuid not null references packets_sent on delete cascade,
  digest text not null check(digest ~ '^[0-9a-f]{64}$'),
  revoked_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists cron_leases(
  name text primary key check(name ~ '^[a-z]{1,20}$'), holder uuid not null, until timestamptz not null
);
create table if not exists apollo_requests(
  hour timestamptz primary key check(date_trunc('hour',hour)=hour), count integer not null check(count>=0)
);

alter table packet_links enable row level security;
alter table cron_leases enable row level security;
alter table apollo_requests enable row level security;
drop policy if exists worker_scope on packet_links;
create policy worker_scope on packet_links to mecg_outreach_worker using(true) with check(true);
drop policy if exists worker_scope on cron_leases;
create policy worker_scope on cron_leases to mecg_outreach_worker using(true) with check(true);
drop policy if exists worker_scope on apollo_requests;
create policy worker_scope on apollo_requests to mecg_outreach_worker using(true) with check(true);
drop policy if exists workspace_read on packet_links;
create policy workspace_read on packet_links for select to mecg_outreach_web using(mecg_outreach.actor_role() is not null);
drop policy if exists add_link on packet_links;
create policy add_link on packet_links for insert to mecg_outreach_web with check (can_approve());
drop policy if exists reuse_link on packet_links;
create policy reuse_link on packet_links for update to mecg_outreach_web
  using (actor_role() in ('admin','vp')) with check (actor_role() in ('admin','vp'));

revoke all on packet_links,cron_leases,apollo_requests from public;
grant select on packet_links,cron_leases,apollo_requests to mecg_outreach_web,mecg_outreach_worker;
grant insert on packet_links to mecg_outreach_web;
grant update(approval_id,revoked_at,created_at) on packet_links to mecg_outreach_web;
grant update(revoked_at) on packet_links to mecg_outreach_worker;
grant insert,update on cron_leases,apollo_requests to mecg_outreach_worker;

create table if not exists packet_parts(digest text primary key check(digest ~ '^[0-9a-f]{64}$'), contents bytea not null);
alter table packets_sent add column if not exists layout jsonb;
alter table packet_parts enable row level security;
drop policy if exists worker_scope on packet_parts;
create policy worker_scope on packet_parts to mecg_outreach_worker using(true) with check(true);
drop policy if exists workspace_read on packet_parts;
create policy workspace_read on packet_parts for select to mecg_outreach_web using(mecg_outreach.actor_role() is not null);
drop policy if exists leaders_write on packet_parts;
create policy leaders_write on packet_parts for all to mecg_outreach_web using(mecg_outreach.actor_role() in ('admin','vp')) with check(mecg_outreach.actor_role() in ('admin','vp'));
revoke all on packet_parts from public;
grant select on packet_parts to mecg_outreach_web,mecg_outreach_worker;
grant insert on packet_parts to mecg_outreach_web;
-- A packet's exact file. Images shared by every company's copy are stored once
-- in packet_parts; layout lists each shared digest or how many bytes to take
-- from pdf. A missing part changes the hash, so the callers refuse the file.
create or replace function packet_bytes(packet uuid) returns bytea language sql stable set search_path=pg_catalog as $$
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
create or replace function packet_for_link(hashed text) returns table(pdf bytea,link_digest text,stored_digest text,approved_digest text)
language sql stable security definer set search_path=pg_catalog as $$
  select mecg_outreach.packet_bytes(p.id),l.digest,p.digest,a.snapshot->'pdf'->>'digest'
  from mecg_outreach.packet_links l
  join mecg_outreach.approvals a on a.id=l.approval_id and a.revoked_at is null
  join mecg_outreach.packets_sent p on p.id=l.packet_id and p.mecg_id=a.mecg_id
  where l.token_hash=hashed and l.revoked_at is null
$$;
revoke all on function packet_for_link(text) from public;
grant execute on function packet_for_link(text) to mecg_outreach_web;

-- New flow, new release: acceptance evidence and sign-off are tied to the
-- manifest version, which changed. Make that explicit.
update settings set release=null,revision=revision+1,updated_at=now() where id;
commit;
