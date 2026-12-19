begin;
set local search_path = extensions, public;
select extensions.no_plan();

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status, created_at) values
  ('coffee-chat-closed', 'Coffee chat closed cycle', 'CLOSED', now() - interval '1 year'),
  ('coffee-chat-open', 'Coffee chat open cycle', 'OPEN', now());
insert into auth.users(id, email) values
  ('ca000000-0000-4000-8000-000000000001', 'coffee-board@example.invalid'),
  ('ca000000-0000-4000-8000-000000000002', 'coffee-member@example.invalid'),
  ('ca000000-0000-4000-8000-000000000003', 'coffee-other-board@example.invalid');
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'ca000000-%'
on conflict (issuer, subject) do nothing;
insert into rush.memberships(cycle_id, user_id, role) values
  ('coffee-chat-open', 'ca000000-0000-4000-8000-000000000001', 'BOARD'),
  ('coffee-chat-open', 'ca000000-0000-4000-8000-000000000002', 'MEMBER'),
  ('coffee-chat-closed', 'ca000000-0000-4000-8000-000000000003', 'BOARD');

create function pg_temp.act_as(person uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', person::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'iss', 'http://127.0.0.1:54321/auth/v1', 'sub', person, 'role', 'authenticated')::text, true);
end;
$$;
create temp table request_id(id text primary key);
grant select, insert on request_id to anon, authenticated;
set local role anon;
insert into request_id
select rush.request_coffee_chat('Sam Rivera', ' Sam@example.invalid ', 'SRIV', 'IOE', 'Projects', 'Weekday afternoons');
select extensions.is(
  rush.request_coffee_chat('Sam Rivera', 'sam@example.invalid', null, null, null, 'Tuesdays after 3'),
  (select id from request_id), 'the same normalized email updates the existing request'
);
select extensions.throws_ok($$select rush.request_coffee_chat('', 'x@example.invalid')$$,
  '22023', 'invalid coffee chat details', 'blank name is rejected');
select extensions.throws_ok($$select rush.request_coffee_chat('No At', 'not-an-email')$$,
  '22023', 'invalid coffee chat details', 'invalid email is rejected');
-- Two calls above and three here consume the real email bucket.
do $$
begin
  perform rush.request_coffee_chat('Sam Rivera', 'sam@example.invalid') from generate_series(1, 3);
end;
$$;
select extensions.throws_ok($$select rush.request_coffee_chat('Sam Rivera', 'sam@example.invalid')$$,
  '53400', 'too many requests', 'the email bucket rejects a sixth request');
select extensions.throws_ok($$select * from rush.coffee_chat_requests$$,
  '42501', null, 'anon cannot read the requests');
reset role;
select extensions.results_eq(
  $$select cycle_id, email, uniqname, major, availability from rush.coffee_chat_requests where email = 'sam@example.invalid'$$,
  $$values ('coffee-chat-open'::text, 'sam@example.invalid'::text, 'sriv'::text, 'IOE'::text, 'Tuesdays after 3'::text)$$,
  'one request is filed under the active cycle and retries retain the original optional fields'
);

set local role authenticated;
do $$ begin perform pg_temp.act_as('ca000000-0000-4000-8000-000000000002'); end $$;
select extensions.is((select count(*) from rush.coffee_chat_requests where id = (select id from request_id)),
  0::bigint, 'members cannot see the request');
select extensions.throws_ok($$select rush.set_coffee_chat_status((select id from request_id), 'DONE')$$,
  '42501', 'forbidden', 'members cannot change the status of a known request');
do $$ begin perform pg_temp.act_as('ca000000-0000-4000-8000-000000000003'); end $$;
select extensions.is((select count(*) from rush.coffee_chat_requests where id = (select id from request_id)),
  0::bigint, 'a Board member from a different cycle cannot read the request');
select extensions.throws_ok($$select rush.set_coffee_chat_status((select id from request_id), 'DONE')$$,
  '42501', 'forbidden', 'a Board member from a different cycle cannot change the status');
do $$ begin perform pg_temp.act_as('ca000000-0000-4000-8000-000000000001'); end $$;
select extensions.is((select status from rush.coffee_chat_requests where id = (select id from request_id)),
  'NEW', 'the Board can read requests for its own cycle');
select extensions.lives_ok($$select rush.set_coffee_chat_status((select id from request_id), 'MATCHED', 'Morgan')$$,
  'the Board can match the requester to a member');
select extensions.throws_ok($$select rush.set_coffee_chat_status((select id from request_id), 'LOST')$$,
  '22023', 'invalid status', 'invalid status is rejected');
reset role;
select extensions.is((select status || '|' || matched_with from rush.coffee_chat_requests where id = (select id from request_id)),
  'MATCHED|Morgan', 'the status and match are persisted');
select extensions.results_eq(
  $$select actor_id, metadata from rush.audit_events
    where action = 'COFFEE_CHAT_STATUS_SET' and resource_id = (select id from request_id)$$,
  $$values ('ca000000-0000-4000-8000-000000000001'::uuid, '{"status":"MATCHED"}'::jsonb)$$,
  'the audit records the one accepted change without applicant information'
);

select * from extensions.finish();
rollback;
