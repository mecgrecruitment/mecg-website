-- Coffee chats before applying. A student asks for a 20-minute chat with a member
-- from the Join page; the Board sees the requests, pairs each with a member and
-- marks it done. One request per email per cycle; asking again updates it.
create table if not exists rush.coffee_chat_requests (
  id text primary key default gen_random_uuid()::text,
  cycle_id text not null references rush.rush_cycles (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  email text not null check (char_length(trim(email)) between 3 and 254),
  uniqname text check (uniqname is null or char_length(uniqname) <= 40),
  major text check (major is null or char_length(major) <= 120),
  topics text check (topics is null or char_length(topics) <= 600),
  availability text check (availability is null or char_length(availability) <= 300),
  status text not null default 'NEW' check (status in ('NEW', 'MATCHED', 'DONE', 'DECLINED')),
  matched_with text check (matched_with is null or char_length(matched_with) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cycle_id, email)
);
create index if not exists coffee_chat_requests_cycle_status_idx on rush.coffee_chat_requests (cycle_id, status, created_at);

alter table rush.coffee_chat_requests enable row level security;
alter table rush.coffee_chat_requests force row level security;

create policy coffee_chat_requests_board_read on rush.coffee_chat_requests
for select to authenticated
using (cycle_id in (select rush.actor_cycles_with_role(array['BOARD'::rush.member_role, 'OWNER'::rush.member_role])));

revoke all on rush.coffee_chat_requests from public, anon, authenticated;
grant select on rush.coffee_chat_requests to authenticated;
grant all on rush.coffee_chat_requests to service_role;

-- Public: called by /api/coffee-chats with the anon key, after that route's IP rate limit.
create or replace function rush.request_coffee_chat(
  full_name text,
  email text,
  uniqname text default null,
  major text default null,
  topics text default null,
  availability text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare v_cycle_id text; result_id text; normalized_email text;
begin
  if char_length(trim(coalesce(full_name, ''))) not between 1 and 120
     or char_length(trim(coalesce(request_coffee_chat.email, ''))) not between 3 and 254
     or position('@' in request_coffee_chat.email) = 0 then
    raise exception 'invalid coffee chat details' using errcode = '22023';
  end if;
  normalized_email := lower(trim(request_coffee_chat.email));
  if not rush.check_rate_limit('coffee-chat-email:' || normalized_email) then
    raise exception 'too many requests' using errcode = '53400';
  end if;
  select id into v_cycle_id from rush.rush_cycles where status in ('DRAFT', 'OPEN', 'IN_PROCESS') order by created_at desc limit 1;
  if v_cycle_id is null then raise exception 'recruitment is not open' using errcode = '55000'; end if;
  insert into rush.coffee_chat_requests as request (cycle_id, name, email, uniqname, major, topics, availability)
  values (
    v_cycle_id,
    trim(full_name),
    normalized_email,
    nullif(lower(trim(request_coffee_chat.uniqname)), ''),
    nullif(trim(request_coffee_chat.major), ''),
    nullif(trim(request_coffee_chat.topics), ''),
    nullif(trim(request_coffee_chat.availability), '')
  )
  on conflict on constraint coffee_chat_requests_cycle_id_email_key do update
    set name = excluded.name, uniqname = coalesce(excluded.uniqname, request.uniqname), major = coalesce(excluded.major, request.major),
        topics = coalesce(excluded.topics, request.topics), availability = coalesce(excluded.availability, request.availability),
        status = case when request.status = 'DECLINED' then 'NEW' else request.status end, updated_at = now()
  returning request.id into result_id;
  return result_id;
end;
$$;
revoke all on function rush.request_coffee_chat(text, text, text, text, text, text) from public;
grant execute on function rush.request_coffee_chat(text, text, text, text, text, text) to anon, authenticated, service_role;

-- Board and owners move a request along and note who is taking it.
create or replace function rush.set_coffee_chat_status(request_id text, new_status text, matched_member text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_cycle_id text;
begin
  if new_status not in ('NEW', 'MATCHED', 'DONE', 'DECLINED') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  select cycle_id into v_cycle_id from rush.coffee_chat_requests where id = request_id;
  if v_cycle_id is null or v_cycle_id not in (select rush.actor_cycles_with_role(array['BOARD'::rush.member_role, 'OWNER'::rush.member_role])) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update rush.coffee_chat_requests
  set status = new_status,
      matched_with = case when new_status = 'NEW' then null else coalesce(nullif(trim(matched_member), ''), matched_with) end,
      updated_at = now()
  where id = request_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values ((select rush.actor_id()), v_cycle_id, 'COFFEE_CHAT_STATUS_SET', 'CoffeeChatRequest', request_id, jsonb_build_object('status', new_status));
end;
$$;
revoke all on function rush.set_coffee_chat_status(text, text, text) from public, anon;
grant execute on function rush.set_coffee_chat_status(text, text, text) to authenticated, service_role;
