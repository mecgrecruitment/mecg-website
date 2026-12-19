begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(144);

-- ----------------------------------------------------------------- fixtures
-- dd...01 owner, 02 panel A, 03 panel B, 04 panel C (recused from app5),
-- 05 board only, 06 member, 07 outsider, 08-12 applicants.
insert into auth.users(id, email, raw_user_meta_data)
select ('dd000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'dk' || n || '@example.invalid',
       jsonb_build_object('display_name', 'Decision person ' || n)
from generate_series(1, 12) n;
insert into rush.auth_identities(issuer, subject, app_user_id)
  select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'dd000000-%'
  on conflict (issuer, subject) do nothing;

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values ('dk-cycle', 'Decisions kernel fixture', 'DECISION_LOCK');
insert into rush.memberships(user_id, cycle_id, role) values
  ('dd000000-0000-4000-8000-000000000001', 'dk-cycle', 'OWNER'),
  ('dd000000-0000-4000-8000-000000000002', 'dk-cycle', 'PANEL'),
  ('dd000000-0000-4000-8000-000000000003', 'dk-cycle', 'PANEL'),
  ('dd000000-0000-4000-8000-000000000004', 'dk-cycle', 'PANEL'),
  ('dd000000-0000-4000-8000-000000000005', 'dk-cycle', 'BOARD'),
  ('dd000000-0000-4000-8000-000000000006', 'dk-cycle', 'MEMBER');

insert into rush.pnms(id, name, contact, normalized_contact, auth_user_id)
select 'dk-pnm' || n, 'Synthetic Name ' || n, 'dk-applicant' || n || '@example.invalid', 'dk-applicant' || n || '@example.invalid',
       case n when 1 then 'dd000000-0000-4000-8000-000000000008'::uuid
              when 11 then 'dd000000-0000-4000-8000-000000000010'::uuid
              when 12 then 'dd000000-0000-4000-8000-000000000011'::uuid
              when 13 then 'dd000000-0000-4000-8000-000000000012'::uuid end
from generate_series(1, 13) n;
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at)
select 'dk-app' || n, 'dk-pnm' || n, 'dk-cycle',
       case when n = 8 then 'WITHDRAWN'::rush.application_status else 'FINAL_REVIEW'::rush.application_status end, now()
from generate_series(1, 13) n;

-- Frozen weighted round with two locked evaluations for every "ready" applicant.
insert into rush.rounds(id, cycle_id, kind, name, status, weight) values ('dk-round', 'dk-cycle', 'GROUP_CASE', 'Decision evidence', 'FROZEN', 100);
insert into rush.rubrics(id, round_id, version, minimum_observed_criteria) values ('dk-rubric', 'dk-round', 1, 1);
insert into rush.rubric_criteria(id, rubric_id, key, name, weight, required, position) values ('dk-criterion', 'dk-rubric', 'evidence', 'Evidence', 100, true, 0);
create temp table ready_apps(n int);
insert into ready_apps values (1), (2), (3), (5), (6), (7), (9), (10);
insert into rush.evaluation_assignments(id, round_id, application_id, evaluator_id)
select 'dk-assignment-' || n || '-' || u, 'dk-round', 'dk-app' || n, ('dd000000-0000-4000-8000-00000000000' || u)::uuid
from ready_apps cross join generate_series(1, 2) u;
insert into rush.round_calibration_acknowledgements(round_id, rubric_id, evaluator_id)
select distinct round_id, 'dk-rubric', evaluator_id from rush.evaluation_assignments where round_id = 'dk-round';
insert into rush.evaluations(id, assignment_id, evaluator_id, rubric_id, status, evidence, submitted_at)
select 'dk-evaluation-' || id, id, evaluator_id, 'dk-rubric', 'LOCKED', 'Specific synthetic evidence supporting the observed rating.', now()
from rush.evaluation_assignments where round_id = 'dk-round';
insert into rush.criterion_ratings(evaluation_id, criterion_id, score, note)
select id, 'dk-criterion', 4, 'Observed a clear evidence-based contribution.' from rush.evaluations where rubric_id = 'dk-rubric';
-- Panel C recused from app5.
insert into rush.conflict_declarations(application_id, declarer_id, reason)
values ('dk-app5', 'dd000000-0000-4000-8000-000000000004', 'Synthetic recusal');

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('iss', 'http://127.0.0.1:54321/auth/v1', 'sub', uid::text, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('dd000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid;
$$;
create function pg_temp.cid(n int) returns uuid language sql immutable as $$
  select ('d1000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid;
$$;
-- Runs a statement and returns {sqlstate, message, detail}, or null when it succeeds.
create function pg_temp.err(q text) returns text[] language plpgsql as $$
declare s text; m text; d text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, m = message_text, d = pg_exception_detail;
  return array[s, m, d];
end;
$$;
create function pg_temp.code(e text[]) returns text language sql immutable as $$
  select case when e is null or e[3] is null then null else (e[3]::jsonb) ->> 'code' end;
$$;
create function pg_temp.dec(n int) returns text language sql stable as $$
  select id from rush.decisions where application_id = 'dk-app' || n and status <> 'SUPERSEDED';
$$;
create function pg_temp.fixture_status(n int, s text) returns void language sql as $$
  update rush.applications set status = s::rush.application_status where id = 'dk-app' || n;
$$;

-- ------------------------------------------------------------------ privileges
select extensions.ok(not has_function_privilege('anon', 'rush.cmd_decision_record(uuid,text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.cmd_decision_approve(uuid,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.cmd_decision_release(uuid,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.cmd_decision_release_batch(uuid,text,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.cmd_offer_respond(uuid,text,boolean,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.decision_release_readiness(text,text[])', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.q_hash_board(text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.q_hash_deliberation(text,text)', 'EXECUTE'), 'anonymous callers reach none of the commands or queries');
select extensions.ok(has_function_privilege('authenticated', 'rush.cmd_decision_record(uuid,text,text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'rush.cmd_decision_approve(uuid,text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'rush.cmd_decision_release(uuid,text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'rush.cmd_decision_release_batch(uuid,text,jsonb)', 'EXECUTE')
  and has_function_privilege('authenticated', 'rush.cmd_offer_respond(uuid,text,boolean,text)', 'EXECUTE'), 'signed-in callers may call the commands (authority is decided inside)');
select extensions.ok(not has_function_privilege('authenticated', 'rush.decision_apply_record(uuid,text,text,text,text,boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.decision_apply_approve(uuid,text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.decision_apply_release(uuid,text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.decision_apply_release_batch(uuid,text,text,jsonb)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.offer_apply_respond(uuid,text,text,boolean,boolean,text)', 'EXECUTE'),
  'the cores cannot be called around the kernel commands');

-- ------------------------------------------------------------- record: refusals
select pg_temp.act_as(pg_temp.u(7));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'dk-app1', 'OFFER', 'SECRET-REASON strong evidence')$q$, pg_temp.cid(1))))[1], '42501',
  'an outsider cannot record an outcome');
select pg_temp.act_as(pg_temp.u(5));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'dk-app1', 'OFFER', 'SECRET-REASON strong evidence')$q$, pg_temp.cid(2))))[1], '42501',
  'a board member without DECIDE cannot record an outcome');
select pg_temp.act_as(pg_temp.u(4));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'dk-app5', 'OFFER', 'SECRET-REASON strong evidence')$q$, pg_temp.cid(3))))[1], '42501',
  'a conflicted reviewer cannot record an outcome for that applicant');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'dk-app4', 'OFFER', 'SECRET-REASON strong evidence')$q$, pg_temp.cid(4)))), 'EVIDENCE_NOT_READY',
  'an applicant without two frozen evaluations cannot get an outcome');
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'dk-app8', 'OFFER', 'SECRET-REASON strong evidence')$q$, pg_temp.cid(5)))), 'APPLICATION_WITHDRAWN',
  'a withdrawn applicant cannot get an outcome');
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'dk-app1', 'MAYBE', 'SECRET-REASON strong evidence')$q$, pg_temp.cid(6))))[1], '22023',
  'an unknown outcome is bad input');
update rush.rush_cycles set status = 'IN_PROCESS' where id = 'dk-cycle';
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'dk-app1', 'OFFER', 'SECRET-REASON strong evidence')$q$, pg_temp.cid(7)))), 'CYCLE_NOT_IN_DECISION_LOCK',
  'outcomes are only recorded in decision lock');
update rush.rush_cycles set status = 'DECISION_LOCK' where id = 'dk-cycle';
select extensions.is((select count(*) from rush.command_receipts where command_id in (pg_temp.cid(1), pg_temp.cid(2), pg_temp.cid(3), pg_temp.cid(4), pg_temp.cid(5), pg_temp.cid(6), pg_temp.cid(7))), 0::bigint,
  'a refused command leaves no receipt, so its key can be retried after the fix');

-- ----------------------------------------------------------------------- record
create temp table rec1 as select rush.cmd_decision_record(pg_temp.cid(10), 'dk-app1', 'OFFER', 'SECRET-REASON strong evidence') as r;
select extensions.is((select r ->> 'status' from rec1), 'APPROVED', 'recording an outcome counts as the proposer''s approval');
select extensions.is((select (r ->> 'approvals')::int from rec1), 1, 'one approval after recording');
select extensions.ok((select (r ->> 'proposedByMe')::boolean from rec1), 'the result says the caller proposed it');
select extensions.is((select count(*) from rush.decision_approvals where decision_id = pg_temp.dec(1)), 1::bigint, 'the proposer''s approval is a stored approval');
select extensions.is((select r from rec1), rush.cmd_decision_record(pg_temp.cid(10), 'dk-app1', 'OFFER', 'SECRET-REASON strong evidence'),
  'the same command id returns the stored result');
select extensions.is((select count(*) from rush.decisions where application_id = 'dk-app1'), 1::bigint, 'a replay records nothing twice');
select extensions.is((select count(*) from rush.event_log where command_id = pg_temp.cid(10) and event_type = 'decision.recorded'), 1::bigint, 'one event per recorded outcome');
select extensions.ok((select not bool_or(data::text like '%SECRET-REASON%') from rush.event_log where command_id = pg_temp.cid(10)), 'events carry ids and states, never the reason text');
select pg_temp.act_as(pg_temp.u(3));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'dk-app1', 'REJECT', 'SECRET-REASON another view')$q$, pg_temp.cid(11))))[1], '40001',
  'a second proposal for the same applicant is refused with the current decision');
select extensions.is(((pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'dk-app1', 'REJECT', 'SECRET-REASON another view')$q$, pg_temp.cid(11))))[3]::jsonb) ->> 'decisionId', pg_temp.dec(1),
  'the conflict names the decision that exists');
select extensions.is((select status::text from rush.applications where id = 'dk-app1'), 'FINAL_REVIEW', 'recording changes nothing the applicant can see');

-- ---------------------------------------------------------------------- approve
select pg_temp.act_as(pg_temp.u(2));
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'APPROVED')$q$, pg_temp.cid(12), pg_temp.dec(1)))), 'PROPOSER_CANNOT_APPROVE',
  'the proposer cannot approve their own outcome again');
select pg_temp.act_as(pg_temp.u(7));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'APPROVED')$q$, pg_temp.cid(13), pg_temp.dec(1))))[1], '42501',
  'an outsider cannot approve');
select pg_temp.act_as(pg_temp.u(5));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'APPROVED')$q$, pg_temp.cid(14), pg_temp.dec(1))))[1], '42501',
  'a board member without DECIDE cannot approve');
-- app5: recorded by owner; the recused panel member C may not approve it.
select pg_temp.act_as(pg_temp.u(1));
select extensions.lives_ok(format($q$select rush.cmd_decision_record(%L, 'dk-app5', 'WAITLIST', 'Recusal scenario')$q$, pg_temp.cid(15)), 'owner records app5');
select pg_temp.act_as(pg_temp.u(4));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'APPROVED')$q$, pg_temp.cid(16), pg_temp.dec(5))))[1], '42501',
  'a conflicted reviewer cannot approve');
select extensions.is((select count(*) from rush.decision_approvals where decision_id = pg_temp.dec(5) and approver_id = pg_temp.u(4)), 0::bigint, 'and no approval was stored for them');

select pg_temp.act_as(pg_temp.u(3));
select extensions.is(((pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'PENDING')$q$, pg_temp.cid(17), pg_temp.dec(1))))[3]::jsonb) ->> 'status', 'APPROVED',
  'approving from a stale status returns the current status (40001)');
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'PENDING')$q$, pg_temp.cid(17), pg_temp.dec(1))))[1], '40001', 'the stale approval is a version conflict');
-- Lock prerequisite: evidence must still be complete at approval time.
select pg_temp.act_as(pg_temp.u(1));
select extensions.lives_ok(format($q$select rush.cmd_decision_record(%L, 'dk-app9', 'OFFER', 'Evidence scenario')$q$, pg_temp.cid(18)), 'owner records app9');
update rush.rounds set status = 'ACTIVE' where id = 'dk-round';
select pg_temp.act_as(pg_temp.u(3));
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'APPROVED')$q$, pg_temp.cid(19), pg_temp.dec(9)))), 'EVIDENCE_NOT_READY',
  'lock needs complete evidence: an open round blocks the approval');
update rush.rounds set status = 'FROZEN' where id = 'dk-round';
update rush.rush_cycles set status = 'IN_PROCESS' where id = 'dk-cycle';
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'APPROVED')$q$, pg_temp.cid(19), pg_temp.dec(9)))), 'CYCLE_NOT_IN_DECISION_LOCK',
  'lock needs the cycle in decision lock');
update rush.rush_cycles set status = 'DECISION_LOCK' where id = 'dk-cycle';
select extensions.is((select count(*) from rush.decision_approvals where decision_id = pg_temp.dec(9)), 1::bigint, 'refused approvals store nothing');

create temp table appr1 as select rush.cmd_decision_approve(pg_temp.cid(20), pg_temp.dec(1), 'APPROVED') as r;
select extensions.is((select r ->> 'status' from appr1), 'LOCKED', 'a second independent approver locks the outcome');
select extensions.ok((select (r ->> 'locked')::boolean from appr1), 'the result says it locked');
select extensions.is((select (r ->> 'approvals')::int from appr1), 2, 'two valid approvals');
select extensions.is((select r from appr1), rush.cmd_decision_approve(pg_temp.cid(20), pg_temp.dec(1), 'APPROVED'), 'a replay returns the stored approval');
select extensions.is((select count(*) from rush.decision_approvals where decision_id = pg_temp.dec(1)), 2::bigint, 'a replay approves nothing twice');
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'LOCKED')$q$, pg_temp.cid(21), pg_temp.dec(1)))), 'DECISION_CLOSED',
  'a locked outcome takes no more approvals');
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'APPROVED')$q$, pg_temp.cid(22), pg_temp.dec(1))))[1], '40001',
  'a different command with a stale status is a conflict, not a second approval');

-- Independence when the proposer's approval stops counting: app6, owner proposes,
-- then leaves the panel. One valid approval does not lock; the same person cannot add a second.
select pg_temp.act_as(pg_temp.u(1));
select extensions.lives_ok(format($q$select rush.cmd_decision_record(%L, 'dk-app6', 'OFFER', 'Independence scenario')$q$, pg_temp.cid(23)), 'owner records app6');
update rush.memberships set active = false, revoked_at = now() where user_id = pg_temp.u(1) and cycle_id = 'dk-cycle';
select pg_temp.act_as(pg_temp.u(2));
select extensions.is((select r ->> 'status' from (select rush.cmd_decision_approve(pg_temp.cid(24), pg_temp.dec(6), 'APPROVED') as r) s), 'APPROVED',
  'an approval from someone who left the panel does not count toward the lock');
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_approve(%L, %L, 'APPROVED')$q$, pg_temp.cid(25), pg_temp.dec(6)))), 'ALREADY_APPROVED',
  'the same person cannot approve twice');
select pg_temp.act_as(pg_temp.u(3));
select extensions.is((select r ->> 'status' from (select rush.cmd_decision_approve(pg_temp.cid(26), pg_temp.dec(6), 'APPROVED') as r) s), 'LOCKED',
  'a third person completes two valid approvals');
update rush.memberships set active = true, revoked_at = null where user_id = pg_temp.u(1) and cycle_id = 'dk-cycle';

-- ------------------------------------------------------ release visibility
select pg_temp.act_as(pg_temp.u(8));
select extensions.is((select released_outcome::text from rush.applicant_dashboard()), null, 'the applicant sees no outcome while it is only locked');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_release(%L, %L, 'APPROVED')$q$, pg_temp.cid(30), pg_temp.dec(9)))), 'DECISION_NOT_LOCKED',
  'an outcome that is not locked cannot be released');
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_release(%L, %L)$q$, pg_temp.cid(31), pg_temp.dec(9))))[1], '40001',
  'releasing from a stale status returns the current one');
select pg_temp.act_as(pg_temp.u(5));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_release(%L, %L)$q$, pg_temp.cid(32), pg_temp.dec(1))))[1], '42501', 'a board member without RELEASE cannot release');
select pg_temp.act_as(pg_temp.u(7));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_release(%L, %L)$q$, pg_temp.cid(33), pg_temp.dec(1))))[1], '42501', 'an outsider cannot release');
-- A recused panel member cannot release the applicant they are recused from.
select pg_temp.act_as(pg_temp.u(1));
insert into rush.conflict_declarations(application_id, declarer_id, reason) values ('dk-app6', pg_temp.u(2), 'Synthetic recusal on release');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_release(%L, %L)$q$, pg_temp.cid(34), pg_temp.dec(6))))[1], '42501', 'a conflicted reviewer cannot release');
delete from rush.conflict_declarations where application_id = 'dk-app6' and declarer_id = pg_temp.u(2);

create temp table rel1 as select rush.cmd_decision_release(pg_temp.cid(35), pg_temp.dec(1)) as r;
select extensions.ok((select (r ->> 'released')::boolean from rel1), 'release succeeds');
select extensions.is((select status::text from rush.applications where id = 'dk-app1'), 'OFFERED', 'the application takes the outcome at release');
select extensions.is((select count(*) from rush.job where idempotency_key = 'decision-release:' || pg_temp.dec(1) and kind = 'mail.decision'), 1::bigint, 'release queues exactly one mail job');
select extensions.is((select r from rel1), rush.cmd_decision_release(pg_temp.cid(35), pg_temp.dec(1)), 'a replay returns the stored release');
select extensions.is(((pg_temp.err(format($q$select rush.cmd_decision_release(%L, %L)$q$, pg_temp.cid(36), pg_temp.dec(1))))[3]::jsonb) ->> 'status', 'RELEASED',
  'a different command on a released outcome is a conflict that says it is released');
select extensions.is((select count(*) from rush.job where idempotency_key = 'decision-release:' || pg_temp.dec(1)), 1::bigint, 'and no second mail job exists');
select extensions.is((select count(*) from rush.event_log where aggregate_id = pg_temp.dec(1) and event_type = 'decision.released'), 1::bigint, 'one release event');
select pg_temp.act_as(pg_temp.u(8));
select extensions.is((select released_outcome::text from rush.applicant_dashboard()), 'OFFER', 'the applicant sees the outcome only after release');

-- --------------------------------------------------- withdrawn before release
select pg_temp.act_as(pg_temp.u(1));
insert into rush.decisions(id, cycle_id, application_id, outcome, status, reason, created_by_id, hash_derived)
select 'dk-dec' || n, 'dk-cycle', 'dk-app' || n, 'OFFER', 'LOCKED', 'Synthetic locked outcome', pg_temp.u(1), true from unnest(array[2, 3, 7]) n;
select pg_temp.fixture_status(3, 'WITHDRAWN');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_decision_release(%L, 'dk-dec3')$q$, pg_temp.cid(40)))), 'APPLICATION_WITHDRAWN',
  'an applicant who withdrew before release is not released');
select extensions.is((select status::text from rush.applications where id = 'dk-app3'), 'WITHDRAWN', 'they stay withdrawn');
select extensions.is((select count(*) from rush.notification_outbox where decision_id = 'dk-dec3'), 0::bigint, 'and nothing is queued for them');

-- ------------------------------------------------------------ batch release
select pg_temp.act_as(pg_temp.u(2));
create temp table ready1 as select rush.decision_release_readiness('dk-cycle') as r;
select extensions.is((select (r ->> 'total')::int from ready1), (select count(*)::int from rush.decisions where cycle_id = 'dk-cycle' and status = 'LOCKED'), 'readiness counts every locked outcome');
select extensions.is((select (r ->> 'eligible')::int + (r ->> 'blocked')::int from ready1), (select (r ->> 'total')::int from ready1), 'eligible plus blocked is the total');
select extensions.is((select x ->> 'count' from ready1, jsonb_array_elements(r -> 'blockers') x where x ->> 'code' = 'APPLICATION_WITHDRAWN'), '1', 'readiness names the blocker and how many it affects');
select extensions.ok((select x ->> 'message' is not null from ready1, jsonb_array_elements(r -> 'blockers') x where x ->> 'code' = 'APPLICATION_WITHDRAWN'), 'every blocker carries its message');
select extensions.is((select jsonb_array_length(rush.decision_release_readiness('dk-cycle', array['dk-app2']) -> 'items')), 1, 'readiness can be limited to chosen applicants');
select extensions.is(rush.decision_release_preflight('dk-cycle') -> 'items', (select r -> 'items' from ready1), 'the legacy preflight is the same answer');
select pg_temp.act_as(pg_temp.u(5));
select extensions.is((pg_temp.err($q$select rush.decision_release_readiness('dk-cycle')$q$))[1], '42501', 'readiness is for people who can release');
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_release_batch(%L, 'dk-cycle', %L::jsonb)$q$, pg_temp.cid(41), '[]')))[1], '42501', 'a board member without RELEASE cannot release a batch');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is((pg_temp.err(format($q$select rush.cmd_decision_release_batch(%L, 'dk-cycle', %L::jsonb)$q$, pg_temp.cid(42), '[]')))[1], '40001', 'a stale cohort releases nobody (40001)');
select extensions.is((select count(*) from rush.decisions where cycle_id = 'dk-cycle' and status = 'RELEASED' and id <> pg_temp.dec(1)), 0::bigint, 'and nothing moved');

-- One applicant's mail insert fails; the rest still release.
create function pg_temp.fail_outbox() returns trigger language plpgsql as $$ begin
  if new.decision_id = 'dk-dec7' then raise exception 'provider secret email@example.invalid' using errcode = 'XX000'; end if;
  return new;
end $$;
create trigger fail_outbox before insert on rush.notification_outbox for each row execute function pg_temp.fail_outbox();
create temp table batch1 as select rush.cmd_decision_release_batch(pg_temp.cid(43), 'dk-cycle', (select r -> 'items' from ready1)) as r;
select extensions.is((select (r ->> 'released')::int + (r ->> 'skipped')::int from batch1), (select jsonb_array_length(r -> 'items') from batch1), 'every applicant in the cohort has a result');
select extensions.is((select x ->> 'reasonCode' from batch1, jsonb_array_elements(r -> 'items') x where x ->> 'decisionId' = 'dk-dec7'), 'RELEASE_FAILED', 'the failing applicant is reported as failed');
select extensions.is((select x ->> 'reasonCode' from batch1, jsonb_array_elements(r -> 'items') x where x ->> 'decisionId' = 'dk-dec3'), 'APPLICATION_WITHDRAWN', 'the withdrawn applicant is reported as blocked');
select extensions.ok((select (x ->> 'released')::boolean from batch1, jsonb_array_elements(r -> 'items') x where x ->> 'decisionId' = 'dk-dec2'), 'an eligible applicant is reported as released');
select extensions.is((select status::text from rush.decisions where id = 'dk-dec2'), 'RELEASED', 'and is released');
select extensions.is((select status::text from rush.decisions where id = 'dk-dec7'), 'LOCKED', 'the failed applicant''s decision rolled back');
select extensions.is((select status::text from rush.applications where id = 'dk-app7'), 'FINAL_REVIEW', 'and so did their application');
select extensions.is((select count(*) from rush.event_log where aggregate_id = 'dk-dec7'), 0::bigint, 'and their event');
select extensions.ok((select r::text not like '%provider secret%' and r::text not like '%email@example.invalid%' from batch1), 'the result exposes no provider or SQL text');
select extensions.is(rush.cmd_decision_release_batch(pg_temp.cid(43), 'dk-cycle', (select r -> 'items' from ready1)), (select r from batch1), 'the same command id returns the same per-applicant results');
select extensions.is((select count(*) from rush.job where kind = 'mail.decision'), 3::bigint, 'one mail job per released applicant (three) after the retry');
select extensions.is((select count(*) from rush.job where kind = 'mail.decision'), (select count(*) from rush.decisions where cycle_id = 'dk-cycle' and status = 'RELEASED'), 'mail jobs and released outcomes match one to one');
drop trigger fail_outbox on rush.notification_outbox;
create temp table ready2 as select rush.decision_release_readiness('dk-cycle') as r;
select extensions.is((select (r ->> 'eligible')::int from ready2), 1, 'after the failure is fixed only the failed applicant is still eligible');
create temp table batch2 as select rush.cmd_decision_release_batch(pg_temp.cid(44), 'dk-cycle', (select r -> 'items' from ready2)) as r;
select extensions.is((select (r ->> 'released')::int from batch2), 1, 'a new command releases the one that failed');
select extensions.is((select count(*) from rush.job where kind = 'mail.decision'), 4::bigint, 'four released applicants, four mail jobs, none duplicated');
select extensions.is((select count(*) from rush.notification_outbox where decision_id = 'dk-dec2'), 1::bigint, 'the earlier applicant''s ledger row is still one');

-- --------------------------------------------------------------------- offers
-- app1 (applicant 8) holds a released offer.
select pg_temp.act_as(pg_temp.u(9));
select extensions.is((pg_temp.err(format($q$select rush.cmd_offer_respond(%L, 'dk-app1', true, null)$q$, pg_temp.cid(50))))[1], 'P0002', 'someone else''s offer looks like no offer');
select pg_temp.act_as(pg_temp.u(8));
create temp table acc1 as select rush.cmd_offer_respond(pg_temp.cid(51), 'dk-app1', true, null) as r;
select extensions.is((select r ->> 'response' from acc1), 'ACCEPTED', 'the applicant accepts');
select extensions.is((select (r ->> 'onboardingItemsCreated')::int from acc1), 5, 'five onboarding items are created');
select extensions.is((select count(*) from rush.member_onboarding_items where application_id = 'dk-app1'), 5::bigint, 'five onboarding items exist');
select extensions.is(rush.cmd_offer_respond(pg_temp.cid(51), 'dk-app1', true, null), (select r from acc1), 'a replay returns the stored acceptance');
select extensions.is((pg_temp.err(format($q$select rush.cmd_offer_respond(%L, 'dk-app1', true, null)$q$, pg_temp.cid(52))))[1], '40001', 'a second, different accept command is a conflict');
select extensions.is(((pg_temp.err(format($q$select rush.cmd_offer_respond(%L, 'dk-app1', true, null)$q$, pg_temp.cid(52))))[3]::jsonb) ->> 'response', 'ACCEPTED', 'and says it is already accepted');
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_offer_respond(%L, 'dk-app1', false, 'ACCEPTED')$q$, pg_temp.cid(53)))), 'OFFER_ALREADY_ANSWERED', 'an accepted offer cannot be declined');
select extensions.is((select count(*) from rush.member_onboarding_items where application_id = 'dk-app1'), 5::bigint, 'onboarding was created exactly once');
select extensions.is((select count(*) from rush.event_log where aggregate_id = 'dk-app1' and event_type = 'offer.accepted'), 1::bigint, 'one acceptance event');
select extensions.is((select count(*) from rush.memberships where user_id = pg_temp.u(8)), 0::bigint, 'accepting does not make anyone a member');
-- Deadline: enforced in the database.
select pg_temp.act_as(pg_temp.u(1));
insert into rush.decisions(id, cycle_id, application_id, outcome, status, reason, created_by_id, released_at)
select 'dk-dec' || n, 'dk-cycle', 'dk-app' || n, 'OFFER', case n when 13 then 'LOCKED'::rush.decision_status else 'RELEASED'::rush.decision_status end,
       'Synthetic offer', pg_temp.u(1), case n when 13 then null else now() end from unnest(array[11, 12, 13]) n;
update rush.applications set status = 'OFFERED', offer_expires_at = now() - interval '1 minute' where id = 'dk-app11';
update rush.applications set status = 'OFFERED', offer_expires_at = now() + interval '1 day' where id = 'dk-app12';
select pg_temp.act_as(pg_temp.u(10));
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_offer_respond(%L, 'dk-app11', true, null)$q$, pg_temp.cid(54)))), 'OFFER_EXPIRED', 'an expired offer cannot be accepted');
select extensions.is((select offer_response from rush.applications where id = 'dk-app11'), null, 'and nothing was recorded');
select extensions.is((select count(*) from rush.member_onboarding_items where application_id = 'dk-app11'), 0::bigint, 'and no onboarding was created');
select extensions.is((pg_temp.err($q$select rush.respond_to_offer('dk-app11', true)$q$))[2], 'offer expired', 'the legacy function keeps its old message');
select pg_temp.act_as(pg_temp.u(11));
select extensions.is((select r ->> 'response' from (select rush.cmd_offer_respond(pg_temp.cid(55), 'dk-app12', false, null) as r) s), 'DECLINED', 'an offer before its deadline can be declined');
select extensions.is((select count(*) from rush.member_onboarding_items where application_id = 'dk-app12'), 0::bigint, 'declining creates no onboarding');
select pg_temp.act_as(pg_temp.u(12));
select extensions.is(pg_temp.code(pg_temp.err(format($q$select rush.cmd_offer_respond(%L, 'dk-app13', true, null)$q$, pg_temp.cid(56)))), 'NO_OFFER', 'an unreleased outcome is not an offer');

-- ------------------------------------------------------------ legacy wrappers
select pg_temp.act_as(pg_temp.u(1));
select extensions.lives_ok($q$select rush.create_decision('dk-cycle', 'dk-app10', 'WAITLIST', 'Legacy path')$q$, 'create_decision still works') ;
select extensions.is((pg_temp.err($q$select rush.create_decision('dk-cycle', 'dk-app4', 'WAITLIST', 'Legacy path')$q$))[2], 'complete and freeze two evaluations in every weighted round before deciding', 'create_decision keeps its readiness message');
select extensions.is((select locked from rush.approve_decision(pg_temp.dec(10) )), false, 'a repeat approval by the proposer is answered, not refused (legacy)');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is((select locked from rush.approve_decision(pg_temp.dec(10))), true, 'a second person locks through the legacy function too');
select extensions.is((pg_temp.err(format($q$select rush.approve_decision(%L)$q$, pg_temp.dec(10))))[2], 'decision closed', 'legacy approval of a locked decision keeps its message');

select pg_temp.act_as(pg_temp.u(1));
set local role authenticated;
select extensions.lives_ok($$select rush.set_decision_preview(pg_temp.dec(10), 'Synthetic private correspondence')$$,
  'an authorized owner can save a preview');
select extensions.is((select preview from rush.decision_correspondence where decision_id = pg_temp.dec(10)),
  'Synthetic private correspondence', 'the owner can read the saved preview');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is((select count(*) from rush.decision_correspondence where decision_id = pg_temp.dec(10)), 0::bigint,
  'a blind panel reviewer cannot read the preview');
select extensions.throws_ok($$select rush.set_decision_preview(pg_temp.dec(10), 'Synthetic replacement')$$,
  '42501', 'forbidden', 'the preview route also rejects a blind reviewer');
select extensions.is((select communication_preview from rush.decisions where id = pg_temp.dec(10)), null::text,
  'the legacy decision row contains no applicant email preview');
select extensions.is((select status::text from rush.decisions where id = pg_temp.dec(10)), 'LOCKED',
  'the blind reviewer retains the decision state after both approvals');
reset role;

-- ------------------------------------------------------------- hash queries
insert into rush.hash_votes(cycle_id, application_id, voter_id, vote, stage, note)
values ('dk-cycle', 'dk-app2', pg_temp.u(6), 'YES', 'SPEED_DATING', 'PRIVATE-VOTE-NOTE'),
       ('dk-cycle', 'dk-app9', pg_temp.u(6), 'NO', 'FINAL', 'PRIVATE-VOTE-NOTE');
select pg_temp.act_as(pg_temp.u(2));
create temp table hb_panel as select rush.q_hash_board('dk-cycle') as r;
create temp table hd_panel as select rush.q_hash_deliberation('dk-cycle', 'SPEED_DATING') as r;
select extensions.ok((select (r ->> 'panelOnly')::boolean from hb_panel), 'a PANEL-only viewer is blind');
select extensions.is((select r -> 'recusalCounts' from hb_panel), '{}'::jsonb, 'a blind viewer gets no recusal counts at all');
select extensions.ok((select jsonb_typeof(r -> 'readiness') = 'object' and r -> 'readiness' ? 'dk-app1' from hb_panel), 'a panel member gets decision readiness per applicant id');
select extensions.is((select (r -> 'activeMembersByRole' ->> 'PANEL')::int from hb_panel), 3, 'voter counts are by role, never by person');
select extensions.is((select r -> 'votedApplicationIds' from hd_panel), '["dk-app2"]'::jsonb, 'deliberation returns the applicants this stage already has a vote on');
select extensions.is((select r -> 'votedApplicationIds' from (select rush.q_hash_deliberation('dk-cycle', 'FINAL') as r) s), '[]'::jsonb, 'the final vote has no stage list');
select extensions.ok((select (select r::text from hb_panel) !~* '(synthetic name|@example|decision person|dk-applicant|private-vote|dd000000)'
  and (select r::text from hd_panel) !~* '(synthetic name|@example|decision person|dk-applicant|private-vote|dd000000)'), 'panel-only results carry no name, contact, note, vote or person id');
select extensions.is((select array_agg(k order by k) from hb_panel, jsonb_object_keys(r) k), array['activeMembersByRole', 'impressionCounts', 'panelOnly', 'readiness', 'recusalCounts'], 'the board query has a closed set of keys');
select extensions.is((select array_agg(k order by k) from hd_panel, jsonb_object_keys(r) k), array['panelOnly', 'votedApplicationIds'], 'the deliberation query has a closed set of keys');
select pg_temp.act_as(pg_temp.u(1));
select extensions.is((select (r -> 'recusalCounts' ->> 'dk-app5')::int from (select rush.q_hash_board('dk-cycle') as r) s), 1, 'someone who can see names sees that a recusal exists, as a count');
select extensions.ok((select r::text !~* '(dd000000|synthetic recusal)' from (select rush.q_hash_board('dk-cycle') as r) s), 'but never who declared it or why');
select pg_temp.act_as(pg_temp.u(5));
select extensions.is((select r -> 'readiness' from (select rush.q_hash_board('dk-cycle') as r) s), '{}'::jsonb, 'board without hash-panel access gets no readiness map');
select pg_temp.act_as(pg_temp.u(6));
select extensions.is((pg_temp.err($q$select rush.q_hash_board('dk-cycle')$q$))[1], '42501', 'a plain member cannot read the board query');
select extensions.is((pg_temp.err($q$select rush.q_hash_deliberation('dk-cycle', 'SPEED_DATING')$q$))[1], '42501', 'or the deliberation query');
select pg_temp.act_as(pg_temp.u(7));
select extensions.is((pg_temp.err($q$select rush.q_hash_board('dk-cycle')$q$))[1], '42501', 'an outsider cannot read the board query');

-- ------------------------------------------------- event log: who reads what
-- Security finding 1: outcomes must not travel in event_log, and decision events
-- are readable only by roles that can read rush.decisions, minus the recused.
select extensions.is(
  (select count(*) from rush.event_log where (event_type like 'decision.%' or event_type like 'offer.%' or event_type like 'hash.%')
     and (data ? 'outcome' or data ? 'status' or data ? 'response' or data ? 'fromStatus' or data ? 'score')),
  0::bigint, 'decision, offer and hash events carry no outcome, status or response');
select extensions.ok(
  (select bool_and(data::text !~* '(OFFER|WAITLIST|REJECT|ACCEPTED|DECLINED)') from rush.event_log where event_type in ('decision.recorded', 'decision.released', 'offer.accepted', 'offer.declined')),
  'and no outcome word appears anywhere in their data');
select extensions.ok((select count(*) > 0 from rush.event_log where event_type = 'decision.recorded'), 'decision events exist to be read');
insert into rush.event_log (aggregate_type, aggregate_id, cycle_id, event_type) values ('round', 'dk-round', 'dk-cycle', 'round.transitioned');
create temp table dec_events as
  select e.id, e.data ->> 'applicationId' as app from rush.event_log e where e.cycle_id = 'dk-cycle' and e.event_type like 'decision.%';
grant select on dec_events to authenticated;
-- A BOARD-only member (no DECIDE / RELEASE) sees no decision or offer events, but still sees the others.
select pg_temp.act_as(pg_temp.u(5));
set local role authenticated;
select extensions.is((select count(*) from rush.event_log where event_type like 'decision.%' or event_type like 'offer.%' or event_type like 'hash.%'),
  0::bigint, 'a BOARD-only member reads no decision, offer or hash events');
select extensions.is((select count(*) from rush.event_log where event_type = 'round.transitioned' and cycle_id = 'dk-cycle'),
  1::bigint, 'but still reads the cycle''s other events');
-- A panel member reads decision events (like rush.decisions), not the Board's other events.
select pg_temp.act_as(pg_temp.u(2));
select extensions.is((select count(*) from rush.event_log e where e.id in (select id from dec_events)),
  (select count(*) from dec_events),
  'a panel member who is not recused reads every decision event');
select extensions.is((select count(*) from rush.event_log where event_type = 'round.transitioned' and cycle_id = 'dk-cycle'), 0::bigint,
  'a panel-only member does not read the Board''s event stream');
-- A recused panel member (04, recused from app5) sees nothing about that applicant.
select pg_temp.act_as(pg_temp.u(4));
select extensions.is((select count(*) from rush.event_log e where e.id in (select id from dec_events) and e.data ->> 'applicationId' = 'dk-app5'), 0::bigint,
  'a recused panel member reads no event for the applicant they are recused from');
select extensions.ok((select count(*) from rush.event_log e where e.id in (select id from dec_events) and e.data ->> 'applicationId' <> 'dk-app5') > 0,
  'but reads the other applicants''');
reset role;
-- An Owner who recuses from an applicant loses that applicant's decision events only.
insert into rush.conflict_declarations(application_id, declarer_id, reason) values ('dk-app1', pg_temp.u(1), 'Synthetic owner recusal');
select pg_temp.act_as(pg_temp.u(1));
set local role authenticated;
select extensions.is((select count(*) from rush.event_log e where e.id in (select id from dec_events) and e.data ->> 'applicationId' = 'dk-app1'), 0::bigint,
  'a recused Owner reads no decision event for that applicant');
select extensions.is((select count(*) from rush.event_log e where e.id in (select id from dec_events) and e.data ->> 'applicationId' is distinct from 'dk-app1'),
  (select count(*) from dec_events where app is distinct from 'dk-app1'),
  'but reads the decision events of every other applicant');
select extensions.is((select count(*) from rush.event_log where event_type = 'round.transitioned' and cycle_id = 'dk-cycle'), 1::bigint,
  'and the Owner still reads the cycle''s other events');
reset role;

select * from extensions.finish();
rollback;
