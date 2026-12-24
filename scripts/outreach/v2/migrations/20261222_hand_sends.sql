-- Idempotent upgrade for an already-provisioned mecg_outreach private database.
begin;
set local search_path=mecg_outreach,pg_catalog;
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
    if exists(select 1 from approvals where mecg_id=new.mecg_id and revoked_at is null) then
      raise exception 'This company is already approved for automated sending';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists hand_send_guard on hand_sends;
create trigger hand_send_guard before update on hand_sends for each row execute function guard_hand_send();
revoke all on function guard_hand_send() from public;
-- A company emailed by hand can never also enter the automated sequence.
create or replace function block_double_send() returns trigger language plpgsql security definer set search_path=pg_catalog,mecg_outreach as $$
begin
  if exists(select 1 from hand_sends where mecg_id=new.mecg_id and approved_at is not null) then
    raise exception 'This company is being emailed by hand';
  end if;
  return new;
end $$;
drop trigger if exists no_double_send on approvals;
create trigger no_double_send before insert on approvals for each row execute function block_double_send();
revoke all on function block_double_send() from public;
commit;
