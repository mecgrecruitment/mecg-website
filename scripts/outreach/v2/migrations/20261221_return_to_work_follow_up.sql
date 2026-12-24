-- Idempotent upgrade for an already-provisioned mecg_outreach private database.
-- Adds configurable return-to-work follow-up settings and the follow_ups table.
begin;
set local search_path=mecg_outreach,pg_catalog;

alter table settings
  add column if not exists follow_up_day date not null default '2027-01-05',
  add column if not exists return_offset text not null default 'next_business_day';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'settings_return_offset_check'
      and conrelid = 'mecg_outreach.settings'::regclass
  ) then
    alter table settings
      add constraint settings_return_offset_check
      check (return_offset in ('same_day', 'next_business_day'));
  end if;
end $$;

create table if not exists follow_ups(
  approval_id uuid primary key references approvals on delete cascade,
  mecg_id text not null references companies on delete cascade,
  state text not null check(state in ('scheduled','ready','requested','sending','sent','failed','blocked','skipped')),
  send_day date not null,
  return_day date,
  return_offset text not null default 'next_business_day' check(return_offset in ('same_day','next_business_day')),
  source text not null default 'wave' check(source in ('wave','ooo','manual')),
  thread_id text,
  message_id text unique,
  requested_by uuid references users,
  requested_at timestamptz,
  attempted_at timestamptz,
  checked_at timestamptz,
  sent_at timestamptz,
  problem text,
  updated_at timestamptz not null default now(),
  check(state<>'requested' or (requested_by is not null and requested_at is not null))
);
create index if not exists open_follow_ups on follow_ups(state,send_day) where state in ('ready','requested','sending');

alter table follow_ups enable row level security;

drop policy if exists worker_scope on follow_ups;
create policy worker_scope on follow_ups to mecg_outreach_worker using(true) with check(true);

drop policy if exists workspace_read on follow_ups;
create policy workspace_read on follow_ups for select to mecg_outreach_web using(mecg_outreach.actor_role() is not null);

drop policy if exists add_follow_up on follow_ups;
create policy add_follow_up on follow_ups for insert to mecg_outreach_web with check (actor_role() in ('admin','vp'));

drop policy if exists manage_follow_up on follow_ups;
create policy manage_follow_up on follow_ups for update to mecg_outreach_web
  using (actor_role() in ('admin','vp') or is_principal() or is_approver())
  with check (actor_role() in ('admin','vp') or is_principal() or is_approver());

grant select on follow_ups to mecg_outreach_web, mecg_outreach_worker;
grant insert on follow_ups to mecg_outreach_web;
grant update(state,send_day,return_day,return_offset,source,requested_by,requested_at,problem,updated_at) on follow_ups to mecg_outreach_web;
grant update(follow_up_day,return_offset) on settings to mecg_outreach_web;
grant insert,update on follow_ups to mecg_outreach_worker;

create or replace function guard_follow_up() returns trigger language plpgsql set search_path=pg_catalog,mecg_outreach as $$
begin
  if current_user='mecg_outreach_web' then
    if old.state in ('sending','sent') then
      raise exception 'This follow-up is already sending or sent';
    end if;
    if new.state in ('sending','sent','blocked') then
      raise exception 'This follow-up cannot move to that state';
    end if;
    if new.state='requested' or old.state='requested' then
      if not ((old.state in ('ready','failed') and new.state='requested' and new.requested_by=actor())
           or (old.state='requested' and new.state='ready')) then
        raise exception 'This follow-up cannot move to that state';
      end if;
      if not (is_principal() or exists(select 1 from approvals a where a.id=old.approval_id
           and a.revoked_at is null and is_approver() and a.snapshot->>'senderApproverId'=actor()::text)) then
        raise exception 'Only a designated sender can queue this follow-up';
      end if;
    elsif actor_role() not in ('admin','vp') then
      raise exception 'Only outreach leaders can reschedule or skip a follow-up';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists follow_up_guard on follow_ups;
create trigger follow_up_guard before update on follow_ups for each row execute function guard_follow_up();
revoke all on function guard_follow_up() from public;

create or replace function clear_send_queue() returns trigger language plpgsql security definer set search_path=pg_catalog,mecg_outreach as $$
begin
  if new.frozen then
    update dispatches set state='ready',requested_by=null,requested_at=null,
      problem='The queue was paused. Send it again.',updated_at=new.updated_at where state='requested';
    update follow_ups set state='ready',requested_by=null,requested_at=null,
      problem='The queue was paused. Queue it again.',updated_at=new.updated_at where state='requested';
  end if;
  return new;
end $$;

-- Backfill ready follow-ups for any Email 1 already marked sent without a reply/opt-out.
insert into follow_ups(approval_id,mecg_id,state,send_day,return_offset,source,thread_id,updated_at)
select d.approval_id,d.mecg_id,'ready',
  coalesce((a.snapshot#>>'{messages,1,day}')::date, s.follow_up_day),
  s.return_offset,'wave',ct.apollo_status->>'thread',now()
from dispatches d
join approvals a on a.id=d.approval_id and a.revoked_at is null
join companies c on c.mecg_id=d.mecg_id
left join contacts ct on ct.mecg_id=d.mecg_id and ct.closed_at is null
cross join settings s
where s.id=true
  and d.state='sent'
  and c.responded_at is null
  and c.stage in ('Enrolled','Paused')
on conflict(approval_id) do nothing;

commit;
