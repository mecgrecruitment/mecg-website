begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(12);

-- member and board share a cycle; resting has an inactive profile; committee
-- only holds a role in a closed cycle.
insert into auth.users (id, email, raw_user_meta_data) values
  ('72000000-0000-4000-8000-000000000001', 'cuc-member@example.invalid', '{"display_name":"Context member"}'),
  ('72000000-0000-4000-8000-000000000002', 'cuc-board@example.invalid', '{"display_name":"Context board"}'),
  ('72000000-0000-4000-8000-000000000003', 'cuc-resting@example.invalid', '{"display_name":"Context resting"}'),
  ('72000000-0000-4000-8000-000000000004', 'cuc-committee@example.invalid', '{"display_name":"Context committee"}');
insert into rush.auth_identities (issuer, subject, app_user_id)
select 'https://cuc.example.invalid', id::text, id from rush.profiles where id::text like '72000000-%';
update rush.profiles set active = false where id = '72000000-0000-4000-8000-000000000003';

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles (id, name, status, hash_stage) values ('cuc-cycle', 'Context fixture', 'IN_PROCESS', 'GROUP_CASE');
insert into rush.rush_cycles (id, name, status) values ('cuc-closed', 'Closed context fixture', 'CLOSED');
insert into rush.memberships (id, user_id, cycle_id, role, active) values
  ('cuc-m1', '72000000-0000-4000-8000-000000000001', 'cuc-cycle', 'MEMBER', true),
  ('cuc-m2', '72000000-0000-4000-8000-000000000001', 'cuc-closed', 'MEMBER', false),
  ('cuc-m3', '72000000-0000-4000-8000-000000000002', 'cuc-cycle', 'BOARD', true),
  ('cuc-m4', '72000000-0000-4000-8000-000000000003', 'cuc-cycle', 'MEMBER', true),
  ('cuc-m5', '72000000-0000-4000-8000-000000000004', 'cuc-closed', 'RECRUITMENT_COMMITTEE', true);

select extensions.ok(
  exists(select 1 from pg_proc p where p.oid = 'rush.current_user_context()'::regprocedure and not p.prosecdef and p.proconfig @> array['search_path=""']),
  'current_user_context runs as the caller, so row policies still apply'
);
select extensions.ok(
  has_function_privilege('authenticated', 'rush.current_user_context()', 'EXECUTE')
    and not has_function_privilege('anon', 'rush.current_user_context()', 'EXECUTE'),
  'only signed-in callers can read a context'
);

set local role authenticated;
set local "request.jwt.claims" = '{"iss":"https://cuc.example.invalid","sub":"72000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.is(rush.current_user_context() ->> 'id', '72000000-0000-4000-8000-000000000001', 'the context is the caller''s own');
select extensions.is(rush.current_user_context() #>> '{profile,name}', 'Context member', 'it carries the caller''s profile');
select extensions.is(jsonb_array_length(rush.current_user_context() -> 'memberships'), 1, 'an inactive membership is left out');
select extensions.is(rush.current_user_context() #>> '{memberships,0,cycle,hash_stage}', 'GROUP_CASE', 'the membership carries its cycle');

set local "request.jwt.claims" = '{"iss":"https://cuc.example.invalid","sub":"72000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.is(
  (select jsonb_agg(m ->> 'id') from jsonb_array_elements(rush.current_user_context() -> 'memberships') m),
  '["cuc-m3"]'::jsonb, 'a board member who can read colleagues still gets only their own memberships'
);

set local "request.jwt.claims" = '{"iss":"https://cuc.example.invalid","sub":"72000000-0000-4000-8000-000000000003","role":"authenticated"}';
select extensions.is(rush.current_user_context() #>> '{profile,active}', 'false', 'an inactive profile is reported as inactive');

set local "request.jwt.claims" = '{"iss":"https://cuc.example.invalid","sub":"72000000-0000-4000-8000-000000000004","role":"authenticated"}';
select extensions.is(
  jsonb_array_length(rush.current_user_context() -> 'memberships'),
  (select count(*)::int from rush.memberships m join rush.rush_cycles c on c.id = m.cycle_id
    where m.user_id = '72000000-0000-4000-8000-000000000004' and m.active),
  'a cycle hidden by row policy stays hidden'
);

set local "request.jwt.claims" = '{"iss":"https://cuc.example.invalid","sub":"nobody","role":"authenticated"}';
select extensions.is(rush.current_user_context(), null, 'an unmapped identity has no context');
set local "request.jwt.claims" = '{"iss":"https://attacker.example.invalid","sub":"72000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.is(rush.current_user_context(), null, 'a known subject from another issuer has no context');

set local role anon;
select extensions.throws_ok('select rush.current_user_context()', '42501', null, 'signed-out callers are refused');

select * from extensions.finish();
rollback;
