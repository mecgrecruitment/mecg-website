-- Idempotent upgrade for an already-provisioned mecg_outreach private database.
begin;
set local search_path=mecg_outreach,pg_catalog;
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
