begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(130);

-- State machines (clean-slate step 4). One cycle walks the whole life cycle in the
-- order a real cycle does (only one non-terminal cycle may exist at a time), so
-- every legal transition is exercised in context. Actors: 1 Owner, 2 Board,
-- 3 Panel, 4 and 7 Members, 5 Recruitment Committee, 6 Owner of another cycle.

insert into auth.users(id, email, raw_user_meta_data)
select ('f0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'tr-' || n || '@example.invalid',
       jsonb_build_object('display_name', 'Transition fixture ' || n)
from generate_series(1, 7) n;
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'f0000000-%'
on conflict (issuer, subject) do nothing;

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values
  ('tr-main', 'Transition cycle', 'DRAFT'),
  ('tr-other', 'Other cycle', 'CLOSED'),
  ('tr-arch2', 'Second archive cycle', 'CLOSED'),
  ('tr-old', 'Historical cycle', 'ARCHIVED');
-- No Owner and one Member yet: the draft is deliberately not ready.
insert into rush.memberships(user_id, cycle_id, role, active) values
  ('f0000000-0000-4000-8000-000000000002', 'tr-main', 'BOARD', true),
  ('f0000000-0000-4000-8000-000000000003', 'tr-main', 'PANEL', true),
  ('f0000000-0000-4000-8000-000000000004', 'tr-main', 'MEMBER', true),
  ('f0000000-0000-4000-8000-000000000005', 'tr-main', 'RECRUITMENT_COMMITTEE', true),
  ('f0000000-0000-4000-8000-000000000001', 'tr-arch2', 'OWNER', true),
  ('f0000000-0000-4000-8000-000000000002', 'tr-arch2', 'BOARD', true),
  ('f0000000-0000-4000-8000-000000000006', 'tr-other', 'OWNER', true),
  ('f0000000-0000-4000-8000-000000000001', 'tr-old', 'OWNER', true);
insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata, created_at) values
  (null, 'tr-old', 'CYCLE_STATUS_CHANGED', 'RushCycle', 'tr-old', '{"from":"CLOSED","to":"ARCHIVED"}', now() - interval '36 months');

insert into rush.pnms(id, name, contact, normalized_contact, uniqname)
values ('tr-person-1', 'Transition applicant', 'tr1@umich.edu', 'tr1@umich.edu', 'tr1');
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at)
values ('tr-app-1', 'tr-person-1', 'tr-main', 'GROUP_CASE', now());
-- One round per transition under test; the status column is the starting state.
insert into rush.rounds(id, cycle_id, kind, name, status, weight) values
  ('tr-r-pub',  'tr-main', 'K_PUB',  'Draft round',          'DRAFT',     10),
  ('tr-r-act',  'tr-main', 'K_ACT',  'Published round',      'PUBLISHED', 10),
  ('tr-r-ok',   'tr-main', 'K_OK',   'Fully covered round',  'ACTIVE',    10),
  ('tr-r-none', 'tr-main', 'K_NONE', 'No applicants round',  'ACTIVE',    10),
  ('tr-r-inc',  'tr-main', 'K_INC',  'Incomplete round',     'ACTIVE',    10),
  ('tr-r-open', 'tr-main', 'K_OPEN', 'Open assignment round','ACTIVE',    10),
  ('tr-r-fin',  'tr-main', 'K_FIN',  'Frozen round',         'FROZEN',    10),
  ('tr-r-arch', 'tr-main', 'K_ARCH', 'Finalized round',      'FINALIZED', 10),
  ('tr-r-scr',  'tr-main', 'APPLICATION_SCREEN', 'Screening','ACTIVE',     0);

create function pg_temp.act(n integer) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-' || lpad(n::text, 12, '0'), true);
  perform set_config('request.jwt.claims', json_build_object('iss', 'http://127.0.0.1:54321/auth/v1',
    'sub', 'f0000000-0000-4000-8000-' || lpad(n::text, 12, '0'), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.cid(n integer) returns uuid language sql immutable as
  $$ select ('f1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
-- Runs a statement and reports 'ok' or the SQLSTATE, with the blocker codes from DETAIL.
create function pg_temp.try(q text) returns text language plpgsql as $$
declare d text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return sqlstate || coalesce(':' || (select string_agg(b->>'code', ',' order by b->>'code')
    from jsonb_array_elements(case when d like '{%' then d::jsonb->'blockers' end) b), '');
end $$;
create function pg_temp.detail(q text) returns text language plpgsql as $$
declare d text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d;
end $$;
create function pg_temp.round_cmd(n integer, r text, to_state text, expected text, reason text default null) returns text
language sql as
  $$ select format('select rush.transition_round(%L, %L, %L, %L, %L)', pg_temp.cid(n), r, to_state, expected, reason) $$;
create function pg_temp.cycle_cmd(n integer, c text, to_state text, expected text, reason text default null) returns text
language sql as
  $$ select format('select rush.transition_cycle(%L, %L, %L, %L, %L)', pg_temp.cid(n), c, to_state, expected, reason) $$;

-- ------------------------------------------------------------- table and shape
select extensions.is(
  (select string_agg(machine || ':' || from_state || '>' || to_state || ':' || capability || ':' || coalesce(readiness_check, '-'), ' ' order by machine, from_state, to_state)
   from rush.state_transitions where machine in ('cycle', 'round')),
  'cycle:CLOSED>ARCHIVED:MANAGE_MEMBERSHIPS:export_since_close cycle:DECISION_LOCK>CLOSED:MANAGE_CYCLE:- cycle:DRAFT>OPEN:MANAGE_CYCLE:cycle_open cycle:IN_PROCESS>DECISION_LOCK:MANAGE_CYCLE:cycle_rounds_closed cycle:OPEN>IN_PROCESS:MANAGE_CYCLE:- round:ACTIVE>FROZEN:MANAGE_CYCLE:round_close round:DRAFT>PUBLISHED:MANAGE_CYCLE:- round:FINALIZED>ARCHIVED:MANAGE_CYCLE:- round:FROZEN>FINALIZED:MANAGE_CYCLE:- round:PUBLISHED>ACTIVE:MANAGE_CYCLE:round_open',
  'the transition table seeds exactly the moves, capabilities and readiness checks the legacy functions allowed');
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'rush.state_transitions'::regclass)
  and has_table_privilege('authenticated', 'rush.state_transitions', 'SELECT')
  and not has_table_privilege('authenticated', 'rush.state_transitions', 'INSERT')
  and not has_table_privilege('authenticated', 'rush.state_transitions', 'UPDATE')
  and not has_table_privilege('service_role', 'rush.state_transitions', 'INSERT')
  and not has_table_privilege('service_role', 'rush.state_transitions', 'UPDATE')
  and not has_table_privilege('service_role', 'rush.state_transitions', 'DELETE'),
  'state_transitions is readable by signed-in users for UI hints and writable by no API role');
select extensions.ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
   from pg_proc p where p.pronamespace = 'rush'::regnamespace
     and p.proname in ('transition_cycle', 'transition_round', 'cycle_readiness', 'round_readiness', 'transition_blockers',
                       'transition_enforce', 'transition_override_allowed', 'set_round_status', 'set_cycle_status', 'archive_cycle_records')),
  'every transition function is a hardened security definer');
select extensions.ok(
  not has_function_privilege('anon', 'rush.transition_cycle(uuid,text,text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.transition_round(uuid,text,text,text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'rush.transition_cycle(uuid,text,text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.transition_blockers(text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.transition_enforce(jsonb,text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.transition_override_allowed(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.kernel_begin(uuid,text,text)', 'EXECUTE'),
  'the writers are callable by signed-in users, the internals and kernel primitives are not');

-- ---------------------------------------------- the status guard (service role)
set local "request.jwt.claims" = '{"role":"service_role"}';
set local role service_role;
select extensions.throws_ok($$update rush.rounds set status = 'ACTIVE' where id = 'tr-r-pub'$$, '42501',
  'status changes go through rush.transition_cycle / rush.transition_round', 'the service role cannot write a round status directly');
select extensions.throws_ok($$update rush.rush_cycles set status = 'OPEN' where id = 'tr-main'$$, '42501',
  'status changes go through rush.transition_cycle / rush.transition_round', 'the service role cannot write a cycle status directly');
select extensions.lives_ok($$update rush.rounds set name = 'Draft round (renamed)' where id = 'tr-r-pub'$$,
  'the guard leaves every other column writable');
select extensions.lives_ok($$update rush.rounds set status = status where id = 'tr-r-pub'$$,
  'a write that does not change the status is not refused');
reset role;
set local role authenticated;

-- ------------------------------------------------- draft cycle: not ready
select pg_temp.act(2);
select extensions.is(rush.cycle_readiness('tr-main')->>'to', 'OPEN', 'readiness defaults to the next legal state');
select extensions.is(
  (select string_agg(b->>'code', ',' order by b->>'code') from jsonb_array_elements(rush.cycle_readiness('tr-main')->'blockers') b),
  'FEW_EVALUATORS,NO_OWNER,NO_QUESTIONS,ROUND_WITHOUT_RUBRIC,WINDOW_MISSING',
  'a bare draft reports dates, portal questions, rubrics, role coverage and the evaluator warning');
select extensions.is(rush.cycle_readiness('tr-main')->>'ready', 'false', 'the draft is not ready');
select extensions.is(rush.cycle_readiness('tr-main')->>'canOverride', 'false', 'cycle setup blockers are never overridable');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(1, 'tr-main', 'OPEN', 'DRAFT')),
  'P0001:FEW_EVALUATORS,NO_OWNER,NO_QUESTIONS,ROUND_WITHOUT_RUBRIC,WINDOW_MISSING',
  'opening an unready draft is refused with the blocker list (the warning rides along but does not block)');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(2, 'tr-main', 'OPEN', 'DRAFT', 'Open it anyway please, we are late')),
  'P0001:FEW_EVALUATORS,NO_OWNER,NO_QUESTIONS,ROUND_WITHOUT_RUBRIC,WINDOW_MISSING',
  'an override reason does not bypass a setup blocker');
select extensions.is((select status::text from rush.rush_cycles where id = 'tr-main'), 'DRAFT', 'a refused open leaves the cycle in draft');
reset role;
select extensions.is((select count(*) from rush.command_receipts where command_id in (pg_temp.cid(1), pg_temp.cid(2))), 0::bigint,
  'a refused command leaves no receipt, so the same key can be retried after the fix');
set local role authenticated;
select pg_temp.act(2);
select extensions.is(pg_temp.try(pg_temp.round_cmd(3, 'tr-r-act', 'ACTIVE', 'PUBLISHED')), 'P0001:CYCLE_STATE',
  'a round cannot open while its cycle is still a draft');
select extensions.is(pg_temp.try('select rush.set_cycle_status(''tr-main'', ''OPEN'')'), 'P0001:FEW_EVALUATORS,NO_OWNER,NO_QUESTIONS,ROUND_WITHOUT_RUBRIC,WINDOW_MISSING',
  'the legacy set_cycle_status wrapper is held to the same readiness');

-- Setup is completed by the Owner/Board in the real UI; here by the fixture owner.
reset role;
update rush.rush_cycles set opens_at = now() + interval '1 day', closes_at = now() + interval '10 days' where id = 'tr-main';
insert into rush.application_questions(cycle_id, key, prompt, sort_order) values ('tr-main', 'why', 'Why MECG?', 0);
insert into rush.rubrics(id, round_id, version, minimum_observed_criteria)
select 'tr-rub-' || r.id, r.id, 1, 1 from rush.rounds r where r.cycle_id = 'tr-main' and r.kind <> 'APPLICATION_SCREEN';
insert into rush.rubric_criteria(id, rubric_id, key, name, weight, required, position)
select 'tr-crit-' || r.id, 'tr-rub-' || r.id, 'overall', 'Overall', 100, true, 0 from rush.rounds r where r.cycle_id = 'tr-main' and r.kind <> 'APPLICATION_SCREEN';
insert into rush.memberships(user_id, cycle_id, role, active) values
  ('f0000000-0000-4000-8000-000000000001', 'tr-main', 'OWNER', true),
  ('f0000000-0000-4000-8000-000000000007', 'tr-main', 'MEMBER', true);
set local role authenticated;
select pg_temp.act(2);
select extensions.is(rush.cycle_readiness('tr-main')->>'ready', 'true', 'a fully set up draft is ready');
select extensions.is(jsonb_array_length(rush.cycle_readiness('tr-main')->'blockers'), 0, 'with no blockers and no warnings left');

-- ----------------------------------------------- authorization at the write
-- Every legal cycle transition needs a capability: refused without it, before any
-- state is revealed or changed.
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(10 + n, 'tr-main', 'OPEN', 'DRAFT')), '42501', 'only Board or Owner may open a cycle: ' || label)
from (values (4, 'member'), (5, 'recruitment committee'), (3, 'panel')) v(n, label)
cross join lateral (select pg_temp.act(n)) a;
select pg_temp.act(6);
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(20, 'tr-main', 'OPEN', 'DRAFT')), '42501',
  'an Owner of another cycle cannot move this one (the cycle comes from the resource)');
select extensions.is(pg_temp.try(pg_temp.round_cmd(21, 'tr-r-pub', 'PUBLISHED', 'DRAFT')), '42501',
  'an Owner of another cycle cannot move this cycle''s round');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(22, 'no-such-cycle', 'OPEN', 'DRAFT')), '42501', 'an unknown cycle reveals nothing');
select extensions.is(pg_temp.try(pg_temp.round_cmd(23, 'no-such-round', 'PUBLISHED', 'DRAFT')), '42501', 'an unknown round reveals nothing');
select pg_temp.act(4);
select extensions.is(pg_temp.try(pg_temp.round_cmd(24, 'tr-r-pub', 'PUBLISHED', 'DRAFT')), '42501', 'a member cannot publish a round');
select extensions.is(pg_temp.try('select rush.set_round_status(''tr-r-pub'', ''PUBLISHED'')'), '42501', 'the legacy round wrapper keeps its Board/Owner gate');
select extensions.is(pg_temp.try('select rush.cycle_readiness(''tr-main'')'), '42501', 'readiness is not readable without MANAGE_CYCLE');
select extensions.is(pg_temp.try('select rush.round_readiness(''tr-r-ok'')'), '42501', 'round readiness is not readable without MANAGE_CYCLE');
select extensions.is(pg_temp.try(format('select rush.kernel_begin(%L, %L)', pg_temp.cid(25), 'x')), '42501', 'kernel primitives stay closed to signed-in users');

-- ---------------------------------------------- DRAFT -> OPEN, replay and CAS
select pg_temp.act(2);
select extensions.is(pg_temp.try('select rush.transition_cycle(''' || pg_temp.cid(30) || ''', ''tr-main'', ''OPEN'', ''IN_PROCESS'')'), '40001',
  'a stale expected status is refused (40001)');
select extensions.is(pg_temp.detail('select rush.transition_cycle(''' || pg_temp.cid(30) || ''', ''tr-main'', ''OPEN'', ''IN_PROCESS'')')::jsonb,
  '{"id":"tr-main","status":"DRAFT","expectedStatus":"IN_PROCESS"}'::jsonb, 'the 40001 DETAIL carries the current snapshot');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(31, 'tr-main', 'NOT_A_STATUS', 'DRAFT')), '22023', 'an unknown status is rejected as bad input');
select extensions.is(pg_temp.try('select rush.transition_cycle(''' || pg_temp.cid(32) || ''', ''tr-main'', ''OPEN'', null)'), '22023', 'the expected status is required');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(33, 'tr-main', 'CLOSED', 'DRAFT')), 'P0001:ILLEGAL_TRANSITION', 'DRAFT -> CLOSED is not a legal move');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(34, 'tr-main', 'IN_PROCESS', 'DRAFT')), 'P0001:ILLEGAL_TRANSITION', 'DRAFT -> IN_PROCESS skips OPEN and is refused');
select extensions.is((select rush.transition_cycle(pg_temp.cid(35), 'tr-main', 'OPEN', 'DRAFT')::text),
  '{"id": "tr-main", "to": "OPEN", "from": "DRAFT", "status": "OPEN", "changed": true, "override": false}', 'the Board opens a ready draft');
select extensions.is(rush.transition_cycle(pg_temp.cid(35), 'tr-main', 'OPEN', 'DRAFT')::text,
  '{"id": "tr-main", "to": "OPEN", "from": "DRAFT", "status": "OPEN", "changed": true, "override": false}',
  'repeating the same command id replays the stored result');
select extensions.is((select count(*) from rush.event_log where command_id = pg_temp.cid(35)), 1::bigint, 'a replay writes no second event');
select extensions.is((select count(*) from rush.audit_events where cycle_id = 'tr-main' and action = 'CYCLE_STATUS_CHANGED' and metadata->>'to' = 'OPEN'), 1::bigint,
  'a replay writes no second legacy audit row');
select extensions.is((select event_type || ':' || data::text from rush.event_log where command_id = pg_temp.cid(35)),
  'cycle.transitioned:{"to": "OPEN", "from": "DRAFT"}', 'the event records the move');
select extensions.is(pg_temp.try(pg_temp.round_cmd(35, 'tr-r-pub', 'PUBLISHED', 'DRAFT')), '22023',
  'a command id cannot be reused for a different command name');
select extensions.is(rush.transition_cycle(pg_temp.cid(36), 'tr-main', 'OPEN', 'OPEN')->>'changed', 'false', 'moving to the current status is a recorded no-op');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(37, 'tr-main', 'IN_PROCESS', 'DRAFT')), '40001', 'a stale client cannot repeat the move once the status has changed');

-- ----------------------------------------------------- OPEN -> IN_PROCESS
select extensions.is(pg_temp.try(pg_temp.round_cmd(40, 'tr-r-pub', 'PUBLISHED', 'DRAFT')), 'ok', 'round DRAFT -> PUBLISHED is allowed to the Board');
select extensions.is(pg_temp.try(pg_temp.round_cmd(41, 'tr-r-act', 'ACTIVE', 'PUBLISHED')), 'ok', 'round PUBLISHED -> ACTIVE is allowed once the cycle is open');
select extensions.is(pg_temp.try(pg_temp.round_cmd(42, 'tr-r-pub', 'ACTIVE', 'PUBLISHED')), 'ok', 'the published round can open too');
select extensions.is(pg_temp.try(pg_temp.round_cmd(43, 'tr-r-act', 'DRAFT', 'ACTIVE')), 'P0001:ILLEGAL_TRANSITION', 'there is no way back to draft');
select extensions.is(pg_temp.try(pg_temp.round_cmd(44, 'tr-r-ok', 'FINALIZED', 'ACTIVE')), 'P0001:ILLEGAL_TRANSITION', 'ACTIVE -> FINALIZED skips FROZEN and is refused');
select extensions.is(pg_temp.try(pg_temp.round_cmd(45, 'tr-r-ok', 'FROZEN', 'PUBLISHED')), '40001', 'a stale round status is refused (40001)');
select extensions.is(pg_temp.detail(pg_temp.round_cmd(45, 'tr-r-ok', 'FROZEN', 'PUBLISHED'))::jsonb,
  '{"id":"tr-r-ok","cycleId":"tr-main","status":"ACTIVE","expectedStatus":"PUBLISHED"}'::jsonb, 'the round snapshot names the current status');
select pg_temp.act(5);
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(46, 'tr-main', 'IN_PROCESS', 'OPEN')), '42501', 'the Recruitment Committee cannot advance the cycle');
select pg_temp.act(3);
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(47, 'tr-main', 'IN_PROCESS', 'OPEN')), '42501', 'a Panel member cannot advance the cycle');
select pg_temp.act(2);
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(48, 'tr-main', 'IN_PROCESS', 'OPEN')), 'ok', 'the Board moves OPEN -> IN_PROCESS');

-- Coverage fixtures for the close tests (as the database owner).
reset role;
insert into rush.round_participations(round_id, application_id, rubric_id, required_evaluators, assignment_policy, advanced_by)
select r, 'tr-app-1', 'tr-rub-' || r, 2, '{}', 'f0000000-0000-4000-8000-000000000001' from unnest(array['tr-r-ok', 'tr-r-inc', 'tr-r-open']) r;
insert into rush.evaluation_assignments(id, round_id, application_id, evaluator_id, status)
select 'tr-asg-' || r || '-' || g, r, 'tr-app-1', ('f0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'SUBMITTED'
from unnest(array['tr-r-ok', 'tr-r-open']) r cross join (values (4), (7)) gr(g);
insert into rush.round_calibration_acknowledgements(round_id, rubric_id, evaluator_id)
select r, 'tr-rub-' || r, ('f0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid
from unnest(array['tr-r-ok', 'tr-r-open']) r cross join (values (4), (7)) gr(g);
insert into rush.evaluations(id, assignment_id, evaluator_id, rubric_id, status, version, evidence, submitted_at)
select 'tr-eval-' || r || '-' || g, 'tr-asg-' || r || '-' || g, ('f0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
       'tr-rub-' || r, 'SUBMITTED', 1, 'Synthetic evidence', now()
from unnest(array['tr-r-ok', 'tr-r-open']) r cross join (values (4), (7)) gr(g);
insert into rush.criterion_ratings(evaluation_id, criterion_id, score)
select e.id, 'tr-crit-' || a.round_id, 4 from rush.evaluations e join rush.evaluation_assignments a on a.id = e.assignment_id where e.id like 'tr-eval-%';
-- An unfinished record in the otherwise covered round.
insert into rush.evaluation_assignments(id, round_id, application_id, evaluator_id, status)
values ('tr-asg-open-extra', 'tr-r-open', 'tr-app-1', 'f0000000-0000-4000-8000-000000000003', 'ASSIGNED');
set local role authenticated;
select pg_temp.act(2);

-- --------------------------------------------------- round close: readiness
select extensions.is(rush.round_readiness('tr-r-ok')->>'to', 'FROZEN', 'round readiness defaults to the next legal state');
select extensions.is(rush.round_readiness('tr-r-ok')->>'ready', 'true', 'a fully covered round is ready to close');
select extensions.is((select string_agg(b->>'code', ',') from jsonb_array_elements(rush.round_readiness('tr-r-none')->'blockers') b), 'NO_APPLICANTS', 'an empty round reports NO_APPLICANTS');
select extensions.is((select string_agg(b->>'code', ',') from jsonb_array_elements(rush.round_readiness('tr-r-inc')->'blockers') b), 'INCOMPLETE_COVERAGE', 'an enrolled but unevaluated applicant reports INCOMPLETE_COVERAGE');
select extensions.is((select string_agg(b->>'code', ',') from jsonb_array_elements(rush.round_readiness('tr-r-open')->'blockers') b), 'OPEN_ASSIGNMENTS', 'an unfinished assignment reports OPEN_ASSIGNMENTS');
select extensions.is(rush.round_readiness('tr-r-inc')->>'canOverride', 'false', 'the Board cannot override: the predicate is Owner only');
select extensions.is(rush.round_readiness('tr-r-scr')->>'ready', 'true', 'a screening round has its own batch contract and no interview coverage blockers');
select extensions.is(rush.round_readiness('tr-r-inc')->'blockers'->0->>'fix', 'round.coverage', 'each blocker names where it is fixed');
select extensions.is(rush.round_readiness('tr-r-inc')->'blockers'->0->>'fixId', 'tr-r-inc', 'and which record');

-- Each blocker type refuses the close, for the Board with or without a reason.
select extensions.is(pg_temp.try(pg_temp.round_cmd(50, 'tr-r-none', 'FROZEN', 'ACTIVE')), 'P0001:NO_APPLICANTS', 'close is blocked when no applicants are enrolled');
select extensions.is(pg_temp.try(pg_temp.round_cmd(51, 'tr-r-inc', 'FROZEN', 'ACTIVE')), 'P0001:INCOMPLETE_COVERAGE', 'close is blocked while applicants lack two valid evaluations');
select extensions.is(pg_temp.try(pg_temp.round_cmd(52, 'tr-r-open', 'FROZEN', 'ACTIVE')), 'P0001:OPEN_ASSIGNMENTS', 'close is blocked while assignments are unfinished');
select extensions.is(pg_temp.try(pg_temp.round_cmd(53, 'tr-r-inc', 'FROZEN', 'ACTIVE', 'Board says close it anyway')), '42501', 'a Board reason cannot override: Owner only');
select extensions.is(pg_temp.try('select rush.set_round_status(''tr-r-inc'', ''FROZEN'')'), 'P0001:INCOMPLETE_COVERAGE', 'the legacy round wrapper enforces the same blockers');
select extensions.is((select status::text from rush.rounds where id = 'tr-r-inc'), 'ACTIVE', 'every refused close left the round open');
select extensions.is((select count(*) from rush.event_log where aggregate_id in ('tr-r-none', 'tr-r-inc', 'tr-r-open')), 0::bigint, 'refusals write no events');

-- Owner: a reason is required, bounded and recorded.
select pg_temp.act(1);
select extensions.is(rush.round_readiness('tr-r-inc')->>'canOverride', 'true', 'the Owner can override');
select extensions.is(pg_temp.try(pg_temp.round_cmd(54, 'tr-r-inc', 'FROZEN', 'ACTIVE')), 'P0001:INCOMPLETE_COVERAGE', 'the Owner still needs a reason');
select extensions.is(pg_temp.try(pg_temp.round_cmd(55, 'tr-r-inc', 'FROZEN', 'ACTIVE', '   ')), 'P0001:INCOMPLETE_COVERAGE', 'a blank reason does not count');
select extensions.is(pg_temp.try(pg_temp.round_cmd(56, 'tr-r-inc', 'FROZEN', 'ACTIVE', 'too short')), '22023', 'a reason under ten characters is refused');
select extensions.is(pg_temp.detail(pg_temp.round_cmd(57, 'tr-r-inc', 'FROZEN', 'ACTIVE'))::jsonb->>'canOverride', 'true', 'the refusal tells the UI the Owner may continue with a reason');
select extensions.is(pg_temp.try(pg_temp.round_cmd(58, 'tr-r-inc', 'FROZEN', 'ACTIVE', 'Applicant withdrew mid-round; closing for the deadline')), 'ok', 'the Owner closes with an override reason');
select extensions.is((select status::text from rush.rounds where id = 'tr-r-inc'), 'FROZEN', 'and the round is frozen');
select extensions.is(pg_temp.try(pg_temp.round_cmd(59, 'tr-r-none', 'FROZEN', 'ACTIVE', 'Round was never used; closing it')), 'ok', 'an empty round can be closed with a reason');
select extensions.is(pg_temp.try(pg_temp.round_cmd(60, 'tr-r-open', 'FROZEN', 'ACTIVE', 'Extra assignment abandoned; closing it')), 'ok', 'a round with an unfinished assignment can be closed with a reason');
select extensions.is(
  (select event_type || ':' || (data->>'override') || ':' || (data->'overriddenBlockers')::text from rush.event_log where command_id = pg_temp.cid(58)),
  'round.transition_overridden:true:["INCOMPLETE_COVERAGE"]',
  'the override and the bypassed blocker codes are recorded in event_log, without the free-text reason');
select extensions.is((select actor_id from rush.event_log where command_id = pg_temp.cid(58)), 'f0000000-0000-4000-8000-000000000001'::uuid, 'attributed to the Owner');
select extensions.ok((select not bool_or(data::text ilike '%closing for the deadline%' or data ? 'overrideReason') from rush.event_log where command_id = pg_temp.cid(58)),
  'the immutable event holds no free text: the override reason is not in event_log at all');
reset role;
select extensions.is((select metadata - 'via' from rush.audit_events where resource_id = 'tr-r-inc' and action = 'ROUND_STATUS_CHANGED'),
  '{"to": "FROZEN", "from": "ACTIVE", "override": true, "overrideReason": "Applicant withdrew mid-round; closing for the deadline", "overriddenBlockers": ["INCOMPLETE_COVERAGE"]}'::jsonb,
  'the audit row (which has retention) carries the override reason');
set local role authenticated;
select pg_temp.act(2);
-- A clean close needs no reason, locks submitted work, and ignores a spare reason.
select extensions.is(pg_temp.try(pg_temp.round_cmd(61, 'tr-r-ok', 'FROZEN', 'ACTIVE', 'Not needed because coverage is complete')), 'ok', 'the Board closes a fully covered round');
select extensions.is((select event_type from rush.event_log where command_id = pg_temp.cid(61)), 'round.transitioned', 'an unneeded reason is not recorded as an override');
reset role;
select extensions.is((select count(*) from rush.evaluations where id like 'tr-eval-tr-r-ok-%' and status = 'LOCKED'), 2::bigint, 'closing locks submitted evaluations');
select extensions.is((select count(*) from rush.evaluation_assignments where round_id = 'tr-r-ok' and status = 'LOCKED'), 2::bigint, 'and submitted assignments');
set local role authenticated;
select pg_temp.act(2);
-- A hard blocker is never overridable.
select extensions.is(pg_temp.try(pg_temp.round_cmd(62, 'tr-r-scr', 'FROZEN', 'ACTIVE')), 'ok', 'a screening round closes without interview coverage');

-- ----------------------------------------- the rest of the round machine
select extensions.is(pg_temp.try(pg_temp.round_cmd(63, 'tr-r-fin', 'FINALIZED', 'FROZEN')), 'ok', 'round FROZEN -> FINALIZED is allowed');
select extensions.is(pg_temp.try(pg_temp.round_cmd(64, 'tr-r-arch', 'ARCHIVED', 'FINALIZED')), 'ok', 'round FINALIZED -> ARCHIVED is allowed');
select extensions.is(pg_temp.try(pg_temp.round_cmd(65, 'tr-r-arch', 'ACTIVE', 'ARCHIVED')), 'P0001:ILLEGAL_TRANSITION', 'an archived round never reopens');
select pg_temp.act(4);
select extensions.is(pg_temp.try(pg_temp.round_cmd(66, 'tr-r-fin', 'ARCHIVED', 'FINALIZED')), '42501', 'a member cannot archive a round');
select pg_temp.act(5);
select extensions.is(pg_temp.try(pg_temp.round_cmd(67, 'tr-r-fin', 'ARCHIVED', 'FINALIZED')), '42501', 'the Recruitment Committee cannot archive a round');
select pg_temp.act(3);
select extensions.is(pg_temp.try(pg_temp.round_cmd(68, 'tr-r-scr', 'FINALIZED', 'FROZEN')), '42501', 'a Panel member cannot finalize a round');
select pg_temp.act(2);

-- ----------------------------------------------- IN_PROCESS -> DECISION_LOCK
select extensions.is(rush.cycle_readiness('tr-main')->>'to', 'DECISION_LOCK', 'the cycle is next in line for the lock');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(70, 'tr-main', 'DECISION_LOCK', 'IN_PROCESS')), 'P0001:ROUNDS_OPEN', 'the lock is refused while a round is still open');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(71, 'tr-main', 'DECISION_LOCK', 'IN_PROCESS', 'Owner override attempt should not help')), 'P0001:ROUNDS_OPEN', 'rounds-open is not overridable');
reset role;
update rush.rounds set status = 'FROZEN' where cycle_id = 'tr-main' and status in ('DRAFT', 'PUBLISHED', 'ACTIVE');
set local role authenticated;
select pg_temp.act(2);
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(72, 'tr-main', 'DECISION_LOCK', 'IN_PROCESS')), 'ok', 'the lock is allowed once every round is closed (an archived round counts as closed)');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(73, 'tr-main', 'CLOSED', 'DECISION_LOCK')), 'ok', 'the Board closes the cycle');
select extensions.is(pg_temp.try(pg_temp.round_cmd(74, 'tr-r-scr', 'ACTIVE', 'PUBLISHED')), '40001', 'a stale round status still wins over a cycle-state check');

-- ------------------------------------------------ CLOSED -> ARCHIVED (one rule)
select extensions.is(rush.cycle_readiness('tr-main')->>'capability', 'MANAGE_MEMBERSHIPS', 'readiness tells the UI the archive needs the Owner capability');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(80, 'tr-main', 'ARCHIVED', 'CLOSED')), '42501', 'the Board cannot archive through transition_cycle');
select extensions.is(pg_temp.try('select rush.set_cycle_status(''tr-main'', ''ARCHIVED'')'), '42501', 'the Board cannot archive through the legacy Settings path either');
select extensions.is(pg_temp.try('select rush.archive_cycle_records(''tr-main'')'), '42501', 'the Board cannot archive through Cycle records');
select pg_temp.act(1);
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(81, 'tr-main', 'ARCHIVED', 'CLOSED')), 'P0001:EXPORT_REQUIRED', 'the Owner cannot archive without an export since close');
select extensions.is(pg_temp.try('select rush.set_cycle_status(''tr-main'', ''ARCHIVED'')'), 'P0001:EXPORT_REQUIRED', 'Settings (set_cycle_status) enforces the same export rule');
select extensions.is(pg_temp.try('select rush.archive_cycle_records(''tr-main'')'), 'P0001:EXPORT_REQUIRED', 'Cycle records (archive_cycle_records) enforces the same export rule');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(82, 'tr-main', 'ARCHIVED', 'CLOSED', 'Archive without exporting, we are in a hurry')), 'P0001:EXPORT_REQUIRED', 'the export is not overridable, even by the Owner with a reason');
reset role;
-- An export from before the cycle closed does not count.
insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata, created_at)
values (null, 'tr-main', 'CYCLE_RECORDS_EXPORTED', 'RushCycle', 'tr-main', '{"section":"all"}', now() - interval '3 days');
set local role authenticated;
select pg_temp.act(1);
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(83, 'tr-main', 'ARCHIVED', 'CLOSED')), 'P0001:EXPORT_REQUIRED', 'a stale export does not unlock the archive');
select extensions.is(pg_temp.try('select rush.export_cycle_records(''tr-main'', ''projects'')'), 'ok', 'a projects-only export is recorded');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(84, 'tr-main', 'ARCHIVED', 'CLOSED')), 'P0001:EXPORT_REQUIRED', 'but it does not unlock the archive');
select extensions.is(pg_temp.try('select rush.export_cycle_records(''tr-main'', ''records'')'), 'ok', 'a member-tool records export is recorded');
select pg_temp.act(2);
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(85, 'tr-main', 'ARCHIVED', 'CLOSED')), '42501', 'after the export the Board still cannot archive');
select extensions.is(pg_temp.try('select rush.set_cycle_status(''tr-main'', ''ARCHIVED'')'), '42501', 'on either legacy entry point');
select pg_temp.act(1);
select extensions.is(rush.archive_cycle_records('tr-main')::text, '{"status": "ARCHIVED", "changed": true}', 'the Owner archives from Cycle records once exported');
select extensions.is(rush.archive_cycle_records('tr-main')::text, '{"status": "ARCHIVED", "changed": false}', 'archiving again is an idempotent no-op');
select extensions.is((select status::text from rush.rush_cycles where id = 'tr-main'), 'ARCHIVED', 'the cycle is archived');
select extensions.is((select count(*) from rush.audit_events where cycle_id = 'tr-main' and action = 'CYCLE_STATUS_CHANGED' and metadata->>'to' = 'ARCHIVED'), 1::bigint,
  'the archive is audited so retention keeps working');
select extensions.isnt(rush.cycle_records_overview('tr-main')->'cycle'->>'archivedAt', null, 'the archived date is derived from that audit row');
select extensions.is(pg_temp.try(pg_temp.cycle_cmd(86, 'tr-main', 'CLOSED', 'ARCHIVED')), 'P0001:ILLEGAL_TRANSITION', 'an archived cycle never reopens');
-- Historical archives stay readable.
select extensions.is((select count(*) from rush.rush_cycles where id in ('tr-main', 'tr-old') and status = 'ARCHIVED'), 2::bigint, 'archived cycles stay readable');
select extensions.is(rush.cycle_records_overview('tr-old')->'cycle'->>'status', 'ARCHIVED', 'a historical archive still opens in Cycle records');
select extensions.isnt(rush.cycle_records_overview('tr-old')->'cycle'->>'archivedAt', null, 'with its original archive date');

-- Legacy Settings path, second cycle: same rule, other door.
select extensions.is(pg_temp.try('select rush.set_cycle_status(''tr-arch2'', ''ARCHIVED'')'), 'P0001:EXPORT_REQUIRED', 'set_cycle_status refuses an unexported archive for the Owner');
select extensions.is(pg_temp.try('select rush.export_cycle_records(''tr-arch2'', ''all'')'), 'ok', 'the Owner exports the second cycle');
select extensions.is(pg_temp.try('select rush.set_cycle_status(''tr-arch2'', ''ARCHIVED'')'), 'ok', 'set_cycle_status then archives it for the Owner');
select extensions.is((select status::text from rush.rush_cycles where id = 'tr-arch2'), 'ARCHIVED', 'archived through the same writer');

-- ---------------------------------------------------- event log and receipts
reset role;
select extensions.is(
  (select count(*) from rush.event_log where command in ('cycle.transition', 'round.transition') and cycle_id in ('tr-main', 'tr-arch2')),
  (select count(*) from rush.audit_events where action in ('CYCLE_STATUS_CHANGED', 'ROUND_STATUS_CHANGED') and cycle_id in ('tr-main', 'tr-arch2') and metadata->>'via' in ('transition_cycle', 'transition_round')),
  'every transition writes one event_log row and one legacy audit row');
select extensions.finish();
rollback;
