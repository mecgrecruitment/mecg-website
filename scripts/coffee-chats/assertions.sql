insert into rush.rush_cycles values ('old', 'CLOSED', now() - interval '1 year'), ('w27', 'OPEN', now());
insert into rush.profiles values ('00000000-0000-0000-0000-00000000000b', true), ('00000000-0000-0000-0000-0000000000aa', true);
insert into rush.memberships values ('w27', '00000000-0000-0000-0000-00000000000b', 'BOARD'), ('w27', '00000000-0000-0000-0000-0000000000aa', 'MEMBER');

-- Anyone can ask; asking twice with the same email updates the one request.
set role anon;
select rush.request_coffee_chat('Sam Rivera', ' Sam@UMich.edu ', 'SRIV', 'IOE', 'What projects look like', 'Weekday afternoons') as first_id \gset
select rush.request_coffee_chat('Sam Rivera', 'sam@umich.edu', null, null, null, 'Tuesdays after 3') as second_id \gset
reset role;
do $$ begin
  if (select count(*) from rush.coffee_chat_requests) <> 1 then raise exception 'duplicate request rows'; end if;
  if (select cycle_id from rush.coffee_chat_requests) <> 'w27' then raise exception 'request filed under the wrong cycle'; end if;
  if (select email || '|' || uniqname || '|' || major || '|' || availability from rush.coffee_chat_requests) <> 'sam@umich.edu|sriv|IOE|Tuesdays after 3' then raise exception 'upsert lost or mangled fields: %', (select row_to_json(r) from rush.coffee_chat_requests r); end if;
end $$;

-- Bad input and the per-email limit are refused.
set role anon;
do $$ begin
  begin perform rush.request_coffee_chat('', 'x@umich.edu'); raise exception 'blank name accepted'; exception when sqlstate '22023' then null; end;
  begin perform rush.request_coffee_chat('No At', 'not-an-email'); raise exception 'email without @ accepted'; exception when sqlstate '22023' then null; end;
  perform rush.request_coffee_chat('Sam Rivera', 'sam@umich.edu');
  begin perform rush.request_coffee_chat('Sam Rivera', 'sam@umich.edu'); raise exception 'rate limit not applied'; exception when sqlstate '53400' then null; end;
end $$;
-- anon cannot read the table at all.
do $$ begin
  begin perform 1 from rush.coffee_chat_requests; raise exception 'anon read requests'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- A plain member sees nothing and cannot change status; the board sees the request and can.
set role authenticated;
select set_config('test.actor', '00000000-0000-0000-0000-0000000000aa', false);
do $$ begin
  if (select count(*) from rush.coffee_chat_requests) <> 0 then raise exception 'member read coffee chats'; end if;
  begin perform rush.set_coffee_chat_status((select id from rush.coffee_chat_requests limit 1), 'DONE'); raise exception 'member changed status'; exception when sqlstate '42501' then null; end;
end $$;
select set_config('test.actor', '00000000-0000-0000-0000-00000000000b', false);
do $$ declare rid text; begin
  if (select count(*) from rush.coffee_chat_requests) <> 1 then raise exception 'board cannot read coffee chats'; end if;
  select id into rid from rush.coffee_chat_requests;
  perform rush.set_coffee_chat_status(rid, 'MATCHED', 'Morgan');
  begin perform rush.set_coffee_chat_status(rid, 'LOST'); raise exception 'invalid status accepted'; exception when sqlstate '22023' then null; end;
end $$;
reset role;
do $$ begin
  if (select status || '|' || matched_with from rush.coffee_chat_requests) <> 'MATCHED|Morgan' then raise exception 'status not saved'; end if;
  if (select count(*) from rush.audit_events where action = 'COFFEE_CHAT_STATUS_SET') <> 1 then raise exception 'status change not audited'; end if;
  raise notice 'coffee chat assertions passed';
end $$;
