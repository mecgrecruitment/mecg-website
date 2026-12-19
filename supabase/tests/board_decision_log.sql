begin;
set local search_path = extensions, public;
select extensions.no_plan();

insert into auth.users(id, email, raw_user_meta_data) values
  ('bc000000-0000-4000-8000-000000000001', 'log-member@example.invalid', '{"display_name":"Member"}'),
  ('bc000000-0000-4000-8000-000000000002', 'log-board@example.invalid', '{"display_name":"Board"}'),
  ('bc000000-0000-4000-8000-000000000003', 'log-owner@example.invalid', '{"display_name":"Owner"}'),
  ('bc000000-0000-4000-8000-000000000004', 'log-panel@example.invalid', '{"display_name":"Panel"}'),
  ('bc000000-0000-4000-8000-000000000005', 'log-inactive@example.invalid', '{"display_name":"Inactive"}');
update rush.profiles set active = false where id = 'bc000000-0000-4000-8000-000000000005';
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'bc000000-%'
on conflict (issuer, subject) do nothing;
insert into rush.rush_cycles(id, name, status) values
  ('decision-log-cycle', 'Board decision log cycle', 'CLOSED'),
  ('decision-log-other', 'Other decision log cycle', 'CLOSED');
insert into rush.memberships(cycle_id, user_id, role) values
  ('decision-log-cycle', 'bc000000-0000-4000-8000-000000000001', 'MEMBER'),
  ('decision-log-cycle', 'bc000000-0000-4000-8000-000000000002', 'BOARD'),
  ('decision-log-other', 'bc000000-0000-4000-8000-000000000003', 'OWNER'),
  ('decision-log-cycle', 'bc000000-0000-4000-8000-000000000004', 'PANEL'),
  ('decision-log-cycle', 'bc000000-0000-4000-8000-000000000005', 'BOARD');

create function pg_temp.act_as(person uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', person::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'iss', 'http://127.0.0.1:54321/auth/v1', 'sub', person, 'role', 'authenticated')::text, true);
end;
$$;

create function pg_temp.form(extra jsonb default '{}') returns jsonb language sql immutable as $$
select '{"decidedOn":"2026-11-12","title":"Adopt the spring dues schedule","category":"FINANCE","outcome":"APPROVED","summary":"Dues stay at $40; hardship waivers by request to the treasurer.","votes":{"for":7,"against":1,"abstain":1},"minutesUrl":"https://docs.example.invalid/minutes-nov-12"}'::jsonb || extra;
$$;
create temp table ids(name text primary key, id uuid);
grant select, insert on ids to authenticated;

set local role authenticated;
do $$ begin perform pg_temp.act_as('bc000000-0000-4000-8000-000000000001'); end $$;
select extensions.throws_ok($$select rush.board_decision_log()$$,
  '42501', null, 'member cannot read decisions');
select extensions.throws_ok($$select rush.save_board_decision(null, 0, pg_temp.form())$$,
  '42501', null, 'member cannot record decisions');
do $$ begin perform pg_temp.act_as('bc000000-0000-4000-8000-000000000004'); end $$;
select extensions.throws_ok($$select rush.board_decision_log()$$,
  '42501', null, 'panelist cannot read decisions');
select extensions.throws_ok($$select rush.save_board_decision(null, 0, pg_temp.form())$$,
  '42501', null, 'panelist cannot record decisions');
do $$ begin perform pg_temp.act_as('bc000000-0000-4000-8000-000000000005'); end $$;
select extensions.throws_ok($$select rush.board_decision_log()$$,
  '42501', null, 'inactive Board member cannot read decisions');
select extensions.throws_ok($$select rush.save_board_decision(null, 0, pg_temp.form())$$,
  '42501', null, 'inactive Board member cannot record decisions');

do $$ begin perform pg_temp.act_as('bc000000-0000-4000-8000-000000000002'); end $$;
select extensions.throws_ok($$select * from rush.board_decisions$$,
  '42501', null, 'Board cannot read the underlying table');
select extensions.throws_ok($$select rush.decision_log_is_board()$$,
  '42501', null, 'Board cannot invoke the internal permission helper');
select extensions.is(rush.board_decision_log()->'decisions', '[]'::jsonb, 'the new log is empty');
insert into ids select 'dues', (rush.save_board_decision(null, 0, pg_temp.form())->>'id')::uuid;
insert into ids select 'room', (rush.save_board_decision(null, 0, pg_temp.form(
  '{"decidedOn":"2026-10-01","title":"Book the union room for rush","category":"RECRUITMENT","outcome":"NOTED","summary":"","votes":null,"minutesUrl":""}'
))->>'id')::uuid;
select extensions.results_eq(
  $$select item->>'title', item->>'revision', item->>'createdByName', item->'votes'
    from jsonb_array_elements(rush.board_decision_log()->'decisions') with ordinality as entries(item, position)
    order by position$$,
  $$values ('Adopt the spring dues schedule'::text, '1'::text, 'Board'::text, '{"for":7,"against":1,"abstain":1}'::jsonb),
           ('Book the union room for rush'::text, '1'::text, 'Board'::text, 'null'::jsonb)$$,
  'the log lists decisions newest first and preserves both vote and consensus outcomes'
);
select extensions.throws_ok(format('select rush.save_board_decision(null, %s, %L::jsonb)', revision, form),
  '22023', null, 'rejects ' || label)
from (values
    ('a nonzero creation revision', 1, pg_temp.form()),
    ('an unexpected key', 0, pg_temp.form('{"secret":"x"}')),
    ('a missing required field', 0, pg_temp.form() - 'summary'),
    ('a nonexistent date', 0, pg_temp.form('{"decidedOn":"2026-02-30"}')),
    ('a non-ISO date', 0, pg_temp.form('{"decidedOn":"12/11/2026"}')),
    ('an empty title', 0, pg_temp.form('{"title":""}')),
    ('a padded title', 0, pg_temp.form('{"title":" padded "}')),
    ('an unknown category', 0, pg_temp.form('{"category":"SOCIAL"}')),
    ('an unknown outcome', 0, pg_temp.form('{"outcome":"PASSED"}')),
    ('an incomplete vote', 0, pg_temp.form('{"votes":{"for":3,"against":1}}')),
    ('a fractional vote', 0, pg_temp.form('{"votes":{"for":2.5,"against":1,"abstain":0}}')),
    ('a negative vote', 0, pg_temp.form('{"votes":{"for":-1,"against":1,"abstain":0}}')),
    ('an out-of-range vote', 0, pg_temp.form('{"votes":{"for":201,"against":1,"abstain":0}}')),
    ('a string vote', 0, pg_temp.form('{"votes":"7-1-1"}')),
    ('a non-HTTPS link', 0, pg_temp.form('{"minutesUrl":"http://docs.example.invalid/m"}')),
    ('a script URL', 0, pg_temp.form('{"minutesUrl":"javascript:alert(1)"}')),
    ('an oversized summary', 0, pg_temp.form(jsonb_build_object('summary', repeat('x', 2001)))),
    ('an array payload', 0, '[]'::jsonb)
) as invalid(label, revision, form);

do $$ begin perform pg_temp.act_as('bc000000-0000-4000-8000-000000000003'); end $$;
select extensions.is(
  (select concat_ws('|', result->>'revision', result->>'outcome', result->>'createdByName', result->>'updatedByName')
   from rush.save_board_decision((select id from ids where name = 'dues'), 1,
     pg_temp.form('{"outcome":"DEFERRED","votes":{"for":4,"against":4,"abstain":1}}')) as result),
  '2|DEFERRED|Board|Owner', 'an Owner from another cycle can revise the decision with attribution');
select extensions.throws_ok($$select rush.save_board_decision((select id from ids where name = 'dues'), 1, pg_temp.form())$$,
  '55000', null, 'a stale revision is rejected');
select extensions.throws_ok($$select rush.save_board_decision('bc000000-0000-4000-8000-0000000000ff', 1, pg_temp.form())$$,
  'P0002', null, 'a missing decision is rejected');
select extensions.throws_ok($$select rush.save_board_decision((select id from ids where name = 'dues'), 0, pg_temp.form())$$,
  '22023', null, 'an edit requires a positive revision');
select extensions.is((rush.save_board_decision((select id from ids where name = 'dues'), 2,
  pg_temp.form('{"outcome":"DEFERRED","votes":{"for":4,"against":4,"abstain":1}}'))->>'revision'),
  '2', 'a no-op save retains the revision');
select extensions.is((rush.save_board_decision((select id from ids where name = 'dues'), 2,
  pg_temp.form('{"outcome":"WITHDRAWN","votes":null}'))->'votes'),
  'null'::jsonb, 'withdrawing can clear a recorded vote');

reset role;
select extensions.is((select count(*) from rush.audit_events
  where resource = 'BoardDecision' and resource_id in (select id::text from ids)),
  4::bigint, 'only the two creates and two changed saves are audited');
select extensions.is((select metadata->'changed' from rush.audit_events
  where action = 'BOARD_DECISION_UPDATED' and resource_id = (select id::text from ids where name = 'dues')
    and metadata->>'revision' = '3'),
  '["outcome","votes"]'::jsonb, 'the edit audit records changed field names');
select extensions.ok(not exists (select 1 from rush.audit_events
  where resource = 'BoardDecision' and resource_id in (select id::text from ids)
    and metadata::text ~* '(dues schedule|hardship|union room|minutes-nov|example[.]invalid)'),
  'audit metadata omits titles, summaries, and minutes links');

update rush.memberships set active = false, revoked_at = now() where user_id = 'bc000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$ begin perform pg_temp.act_as('bc000000-0000-4000-8000-000000000002'); end $$;
select extensions.throws_ok($$select rush.board_decision_log()$$,
  '42501', null, 'revoking membership removes Board log access');
reset role;
set local role anon;
select extensions.throws_ok($$select rush.board_decision_log()$$, '42501', null, 'anon cannot read decisions');
select extensions.throws_ok($$select rush.save_board_decision(null, 0, '{}'::jsonb)$$,
  '42501', null, 'anon cannot record decisions');
reset role;

select * from extensions.finish();
rollback;
