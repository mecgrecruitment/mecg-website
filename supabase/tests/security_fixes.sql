begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(74);

-- Security review fixes: org-role escalation, screening round writer, bulk message
-- validation and throttle, retention, rollout shims, idempotency-key reuse.
-- (Event-log visibility and the removal of outcomes from events are in
-- decisions_kernel.sql; the override reason is in transitions.sql.)

-- ---------------------------------------------------------------- fixtures
-- 01 archived-cycle Owner, 02 current Owner, 03 Board, 04 committee, 05 explicit
-- GRANT Owner without any membership, 06 second Board, 07 reviewer (committee).
insert into auth.users(id, email, raw_user_meta_data)
select ('cf000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'sf' || n || '@example.invalid',
       jsonb_build_object('display_name', 'Security fix person ' || n)
from generate_series(1, 8) n;
insert into rush.auth_identities(issuer, subject, app_user_id)
  select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'cf000000-%'
  on conflict (issuer, subject) do nothing;

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values
  ('sf-open', 'Security fixes open cycle', 'OPEN'),
  ('sf-archived', 'Security fixes archived cycle', 'ARCHIVED'),
  ('sf-closed', 'Security fixes closed cycle', 'CLOSED');
insert into rush.memberships(user_id, cycle_id, role) values
  ('cf000000-0000-4000-8000-000000000001', 'sf-archived', 'OWNER'),
  ('cf000000-0000-4000-8000-000000000002', 'sf-open', 'OWNER'),
  ('cf000000-0000-4000-8000-000000000003', 'sf-open', 'BOARD'),
  ('cf000000-0000-4000-8000-000000000004', 'sf-open', 'RECRUITMENT_COMMITTEE'),
  ('cf000000-0000-4000-8000-000000000006', 'sf-open', 'BOARD'),
  ('cf000000-0000-4000-8000-000000000007', 'sf-open', 'RECRUITMENT_COMMITTEE'),
  ('cf000000-0000-4000-8000-000000000008', 'sf-open', 'RECRUITMENT_COMMITTEE'),
  ('cf000000-0000-4000-8000-000000000001', 'sf-closed', 'OWNER');
insert into rush.org_roles (person_id, role, term_start, source, granted_by)
values ('cf000000-0000-4000-8000-000000000005', 'OWNER', current_date - 10, 'GRANT', null);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('cf000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid;
$$;
create function pg_temp.cid(n int) returns uuid language sql immutable as $$
  select ('c1000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid;
$$;
create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('iss', 'http://127.0.0.1:54321/auth/v1', 'sub', uid::text, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.act_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end;
$$;
-- Runs a statement and returns {sqlstate, message, hint}, or null when it succeeds.
create function pg_temp.err(q text) returns text[] language plpgsql as $$
declare s text; m text; h text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, m = message_text, h = pg_exception_hint;
  return array[s, m, h];
end;
$$;

-- ------------------------------------------- 3. strict current Owner (org roles)
select pg_temp.act_as(pg_temp.u(1));
select extensions.is(rush.is_current_owner(), false, 'an Owner of only a closed or archived cycle is not a current Owner');
select extensions.is(rush.org_role_has(array['OWNER']), true,
  'the budget compat rule is unchanged: it still counts that Owner (open Board decision, docs/features/budget-log.md)');
select extensions.is((pg_temp.err(format($q$select rush.cmd_org_role_grant(%L, %L, 'OWNER')$q$, pg_temp.cid(1), pg_temp.u(1))))[1], '42501',
  'an archived-cycle Owner cannot grant themselves an org role');
select extensions.is((select count(*) from rush.org_roles where person_id = pg_temp.u(1)), 0::bigint, 'and nothing was written');
select pg_temp.act_as(pg_temp.u(3));
select extensions.is(rush.is_current_owner(), false, 'a Board member is not an Owner');
select extensions.is((pg_temp.err(format($q$select rush.cmd_org_role_grant(%L, %L, 'BOARD')$q$, pg_temp.cid(2), pg_temp.u(3))))[1], '42501',
  'a Board member cannot grant org roles');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is(rush.is_current_owner(), true, 'an active Owner of an open cycle is a current Owner');
select pg_temp.act_as(pg_temp.u(5));
select extensions.is(rush.is_current_owner(), true, 'so is an explicit GRANT Owner with no membership at all');
create temp table sf_grant as select rush.cmd_org_role_grant(pg_temp.cid(3), pg_temp.u(3), 'BOARD') as r;
select extensions.is((select count(*) from rush.org_roles where person_id = pg_temp.u(3) and role = 'BOARD' and source = 'GRANT'), 1::bigint,
  'a current Owner grants an org role');

-- The last current Owner grant cannot be ended.
create temp table sf_owner_role as select id from rush.org_roles where person_id = pg_temp.u(5) and role = 'OWNER';
select extensions.is((pg_temp.err(format($q$select rush.cmd_org_role_end(%L, %L)$q$, pg_temp.cid(4), (select id from sf_owner_role))))[1], 'P0001',
  'the last current Owner grant cannot be ended');
select extensions.is((select term_end from rush.org_roles where id = (select id from sf_owner_role)), null::date, 'and it is still open-ended');
select pg_temp.act_as(pg_temp.u(2));
select rush.cmd_org_role_grant(pg_temp.cid(5), pg_temp.u(6), 'OWNER');
select pg_temp.act_as(pg_temp.u(5));
select extensions.is((pg_temp.err(format($q$select rush.cmd_org_role_end(%L, %L)$q$, pg_temp.cid(6), (select id from sf_owner_role))))[1], null,
  'once another Owner grant exists the first can be ended');
select extensions.is((select term_end from rush.org_roles where id = (select id from sf_owner_role)), current_date, 'and it ends today');

-- Cycle-less jobs: only a current Owner reaches them.
insert into rush.job (id, kind, payload, status, attempts, max_attempts, finished_at, last_error, idempotency_key) values
  ('c2000000-0000-4000-8000-000000000001', 'mail.contact', '{"email":"visitor@example.invalid"}', 'DEAD', 5, 5, now(), 'HTTP_500: x', 'sf-dead-cycleless');
select pg_temp.act_as(pg_temp.u(1));
select extensions.is((pg_temp.err(format($q$select rush.cmd_job_retry(%L, 'c2000000-0000-4000-8000-000000000001')$q$, pg_temp.cid(7))))[1], '42501',
  'an archived-cycle Owner cannot retry a cycle-less job');
select extensions.is((select count(*) from rush.job_dead_list()), 0::bigint, 'nor see it in the dead list');
select extensions.is((select dead from rush.job_health()), 0::bigint, 'nor count it in job health');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is((select count(*) from rush.job_dead_list()), 1::bigint, 'a current Owner sees the cycle-less dead job');
select extensions.is((select dead from rush.job_health()), 1::bigint, 'and counts it in job health');
select extensions.is((rush.cmd_job_retry(pg_temp.cid(8), 'c2000000-0000-4000-8000-000000000001')) ->> 'status', 'QUEUED', 'and retries it');

-- ------------------------------------------------ 4. screening round writer
insert into rush.rounds (id, cycle_id, kind, name, status, weight) values
  ('sf-screen', 'sf-open', 'APPLICATION_SCREEN', 'Screening', 'PUBLISHED', 0),
  ('sf-gc', 'sf-open', 'GROUP_CASE', 'Group case', 'PUBLISHED', 50);
insert into rush.rubrics (id, round_id, version, minimum_observed_criteria) values ('sf-rubric', 'sf-screen', 1, 1);
insert into rush.pnms(id, name, contact, normalized_contact)
select 'sf-pnm' || n, 'Screening person ' || n, 'sfa' || n || '@example.invalid', 'sfa' || n || '@example.invalid' from generate_series(1, 2) n;
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at)
select 'sf-app' || n, 'sf-pnm' || n, 'sf-open', 'SUBMITTED', now() from generate_series(1, 2) n;

create function pg_temp.new_batch() returns void language plpgsql as $$
begin
  insert into rush.screening_batches (id, cycle_id, rubric_id, status, created_by)
  values ('sf-batch', 'sf-open', 'sf-rubric', 'DRAFT', pg_temp.u(2));
  insert into rush.screening_packets (id, batch_id, application_id, candidate_code, content, content_hash, redaction_status)
  values ('sf-packet', 'sf-batch', 'sf-app1', 'CAND-1', '{}'::jsonb, 'hash', 'APPROVED');
  insert into rush.screening_reviewers (batch_id, reviewer_id) values
    ('sf-batch', pg_temp.u(4)), ('sf-batch', pg_temp.u(7)), ('sf-batch', pg_temp.u(8));
end $$;
create function pg_temp.proposal() returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('packetId', '5f000000-0000-4000-8000-000000000001', 'reviewerId', r::text))
  from unnest(array[pg_temp.u(4), pg_temp.u(7), pg_temp.u(8)]) r;
$$;
select pg_temp.new_batch();
-- packet ids must be uuids in a proposal; use a uuid-shaped packet id
update rush.screening_packets set id = '5f000000-0000-4000-8000-000000000001' where id = 'sf-packet';

select extensions.ok(
  not has_function_privilege('authenticated', 'rush.transition_round_internal(text,text,text)', 'EXECUTE')
  and not has_function_privilege('service_role', 'rush.transition_round_internal(text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.transition_round_internal(text,text,text)', 'EXECUTE'),
  'the internal round writer is callable by no API role');
select pg_temp.act_as(pg_temp.u(2));
select extensions.is(rush.commit_screening_assignments('sf-batch', pg_temp.proposal(), repeat('a', 64), '{}'::jsonb), 3,
  'committing the screening distribution still assigns three reviews');
select extensions.is((select status::text from rush.rounds where id = 'sf-screen'), 'ACTIVE', 'and opens the round');
select extensions.is(
  (select event_type || ':' || (data ->> 'from') || '>' || (data ->> 'to') || ':' || (data ->> 'reason') from rush.event_log
   where aggregate_type = 'round' and aggregate_id = 'sf-screen' order by id desc limit 1),
  'round.transitioned:PUBLISHED>ACTIVE:SCREENING_DISTRIBUTED', 'the move leaves an event');
select extensions.is(
  (select metadata ->> 'via' from rush.audit_events where resource_id = 'sf-screen' and action = 'ROUND_STATUS_CHANGED' order by id desc limit 1),
  'transition_round_internal', 'and an audit row');
-- Reset a published batch: the round reopens through the same writer.
select rush.reset_screening_batch('sf-batch');
select extensions.is((select status::text from rush.rounds where id = 'sf-screen'), 'PUBLISHED', 'reset puts the round back to PUBLISHED');
select extensions.is(
  (select (data ->> 'from') || '>' || (data ->> 'to') || ':' || (data ->> 'reason') from rush.event_log
   where aggregate_type = 'round' and aggregate_id = 'sf-screen' order by id desc limit 1),
  'ACTIVE>PUBLISHED:SCREENING_BATCH_RESET', 'and that is an event too');
select extensions.is((select status::text from rush.rounds where id = 'sf-gc'), 'PUBLISHED', 'reset leaves other rounds alone');
-- Freeze.
reset role;
select pg_temp.new_batch();
update rush.screening_packets set id = '5f000000-0000-4000-8000-000000000001' where id = 'sf-packet';
select pg_temp.act_as(pg_temp.u(2));
select rush.commit_screening_assignments('sf-batch', pg_temp.proposal(), repeat('b', 64), '{}'::jsonb);
update rush.screening_assignments set status = 'SUBMITTED' where packet_id = '5f000000-0000-4000-8000-000000000001';
select rush.freeze_screening_batch('sf-batch');
select extensions.is((select status::text from rush.rounds where id = 'sf-screen'), 'FROZEN', 'freezing the batch freezes the round');
select extensions.is(
  (select (data ->> 'from') || '>' || (data ->> 'to') || ':' || (data ->> 'reason') from rush.event_log
   where aggregate_type = 'round' and aggregate_id = 'sf-screen' order by id desc limit 1),
  'ACTIVE>FROZEN:SCREENING_FROZEN', 'with an event');
select extensions.is((select status from rush.screening_batches where id = 'sf-batch'), 'FROZEN', 'and the batch is FROZEN');
select extensions.is((pg_temp.err($q$select rush.reset_screening_batch('sf-batch')$q$))[1], '55000', 'a frozen batch still cannot be reset');
-- A FROZEN round with a fresh draft batch: reset moves FROZEN -> PUBLISHED, which only the screening machine allows.
reset role;
delete from rush.screening_batches where id = 'sf-batch';
insert into rush.screening_batches (id, cycle_id, rubric_id, status, created_by) values ('sf-batch', 'sf-open', 'sf-rubric', 'DRAFT', pg_temp.u(2));
select pg_temp.act_as(pg_temp.u(2));
select rush.reset_screening_batch('sf-batch');
select extensions.is((select status::text from rush.rounds where id = 'sf-screen'), 'PUBLISHED', 'reset moves a FROZEN screening round to PUBLISHED through the table');
-- A finished round is not reopened by a reset.
reset role;
update rush.rounds set status = 'FINALIZED' where id = 'sf-screen';
insert into rush.screening_batches (id, cycle_id, rubric_id, status, created_by) values ('sf-batch', 'sf-open', 'sf-rubric', 'DRAFT', pg_temp.u(2));
select pg_temp.act_as(pg_temp.u(2));
select rush.reset_screening_batch('sf-batch');
select extensions.is((select status::text from rush.rounds where id = 'sf-screen'), 'FINALIZED', 'a FINALIZED screening round is left alone by a reset');
-- The writer refuses moves outside the screening machine, and non-screening rounds.
reset role;
select extensions.is((pg_temp.err($q$select rush.transition_round_internal('sf-screen', 'ACTIVE', 'TEST')$q$))[1], '55000', 'a move outside the screening table is refused');
select extensions.is((pg_temp.err($q$select rush.transition_round_internal('sf-gc', 'ACTIVE', 'TEST')$q$))[1], '55000', 'and a non-screening round cannot use the internal writer');
select extensions.is(rush.transition_round_internal('sf-gc', 'PUBLISHED', 'TEST'), false, 'a no-op move reports false and writes nothing');
select extensions.is((pg_temp.err($q$select rush.transition_round_internal('sf-screen', 'FROZEN', 'bad code')$q$))[1], '22023', 'a reason code is required');
select extensions.is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'rush' and p.prosrc ~* 'update\s+rush\.rounds\s+set\s+status'
     and p.proname not in ('transition_round', 'transition_round_internal')),
  0::bigint, 'no other function writes rounds.status: there are exactly two writers');

-- --------------------------------------------- 6. bulk message validation, throttle
select pg_temp.act_as(pg_temp.u(3));
select extensions.is((pg_temp.err(format($q$select rush.cmd_send_board_message(%L, 'sf-open', array['DRAFT'], 's', 'b')$q$, pg_temp.cid(20))))[1], '22023',
  'a DRAFT status is refused');
select extensions.is((pg_temp.err(format($q$select rush.cmd_send_board_message(%L, 'sf-open', array['SUBMITTED', 'NOT_A_STATUS'], 's', 'b')$q$, pg_temp.cid(21))))[1], '22023',
  'an unknown status is refused');
select extensions.is((pg_temp.err(format($q$select rush.cmd_send_board_message(%L, 'sf-open', array['SUBMITTED', null], 's', 'b')$q$, pg_temp.cid(22))))[1], '22023',
  'a null status is refused');
select extensions.is(rush.cmd_send_board_message(pg_temp.cid(23), 'sf-open', array['SUBMITTED', 'NEEDS_INFO'], 's', 'b') ->> 'queued', '2', 'allowed statuses queue one job per applicant');
create temp table sf_throttle(n int, code text, hint text);
do $$
declare i int; e text[];
begin
  for i in 1..11 loop
    e := pg_temp.err(format($q$select rush.cmd_send_board_message(%L, 'sf-open', array['SUBMITTED'], 's', 'b')$q$, pg_temp.cid(30 + i)));
    insert into sf_throttle values (i, e[1], e[3]);
  end loop;
end $$;
-- One send above plus nine here fit the limit of ten; the tenth here is the eleventh overall.
select extensions.is((select count(*) from sf_throttle where code is null), 9::bigint, 'ten bulk sends an hour are allowed per person');
select extensions.is((select code || ':' || hint from sf_throttle where n = 10), 'P0001:RATE_LIMITED', 'the next one is refused with a rate-limit hint');
select extensions.is((select count(*) from sf_throttle where code = 'P0001'), 2::bigint, 'and so are all the others after it');
select extensions.is((pg_temp.err(format($q$select rush.cmd_send_board_message(%L, 'sf-open', array['DRAFT'], 's', 'b')$q$, pg_temp.cid(60))))[1], '22023',
  'validation comes before the throttle: a bad request is still a validation error');
select extensions.is(rush.cmd_send_board_message(pg_temp.cid(23), 'sf-open', array['SUBMITTED', 'NEEDS_INFO'], 's', 'b') ->> 'queued', '2',
  'a replay of an earlier send returns its stored result even when throttled');
select pg_temp.act_as(pg_temp.u(6));
select extensions.is(rush.cmd_send_board_message(pg_temp.cid(61), 'sf-open', array['SUBMITTED'], 's', 'b') ->> 'queued', '2', 'the throttle is per person: another Board member can still send');

-- ------------------------------------------------------------ 7. retention
reset role;
insert into rush.job (id, kind, payload, status, attempts, max_attempts, finished_at, last_error, idempotency_key) values
  ('c2000000-0000-4000-8000-000000000011', 'mail.board_message',
   '{"cycle_id":"sf-open","application_id":"sf-app1","subject":"PRIVATE-SUBJECT","body":"PRIVATE-BODY"}', 'DEAD', 8, 8, now() - interval '31 days',
   'HTTP_400: bad recipient someone@example.invalid', 'sf-old-dead-board'),
  ('c2000000-0000-4000-8000-000000000012', 'mail.reminder',
   '{"email":"person@example.invalid","name":"Person","detail":"PRIVATE-DETAIL"}', 'DEAD', 8, 8, now() - interval '31 days', 'HTTP_500: x', 'sf-old-dead-reminder'),
  ('c2000000-0000-4000-8000-000000000013', 'mail.board_message',
   '{"cycle_id":"sf-open","subject":"KEEP-SUBJECT","body":"KEEP-BODY"}', 'DEAD', 8, 8, now() - interval '2 days', 'HTTP_500: x', 'sf-new-dead-board'),
  ('c2000000-0000-4000-8000-000000000014', 'mail.decision',
   '{"cycle_id":"sf-open","notification_id":"sf-notification","email":"x@example.invalid"}', 'DEAD', 8, 8, now() - interval '40 days', 'HTTP_500: x', 'sf-old-dead-mail');
insert into rush.command_receipts (actor_id, command_id, command, result, created_at) values
  (pg_temp.u(3), 'c3000000-0000-4000-8000-000000000001', 'old.command', '{"private":"result"}', now() - interval '31 days'),
  (pg_temp.u(3), 'c3000000-0000-4000-8000-000000000002', 'new.command', '{"private":"result"}', now() - interval '2 days');
update rush.job_drain_state set last_pruned_at = null where singleton;
select rush.job_drain_record(now());
select extensions.is(
  (select payload from rush.job where idempotency_key = 'sf-old-dead-board'),
  '{"scrubbed": true, "cycle_id": "sf-open"}'::jsonb, 'a DEAD job older than 30 days keeps only its cycle id');
select extensions.is(
  (select payload from rush.job where idempotency_key = 'sf-old-dead-reminder'),
  '{"scrubbed": true}'::jsonb, 'and a cycle-less one keeps nothing');
select extensions.is(
  (select payload from rush.job where idempotency_key = 'sf-old-dead-mail'),
  '{"scrubbed": true, "cycle_id": "sf-open", "notification_id": "sf-notification"}'::jsonb,
  'a mail job keeps the ledger id it is rebuilt from');
select extensions.is(
  (select payload ->> 'subject' from rush.job where idempotency_key = 'sf-new-dead-board'), 'KEEP-SUBJECT', 'a recent DEAD job is untouched');
select extensions.ok(
  (select last_error not like '%someone@example.invalid%' and last_error like 'HTTP_400%' from rush.job where idempotency_key = 'sf-old-dead-board'),
  'the error is kept as a redacted summary');
select extensions.ok(
  (select kind = 'mail.board_message' and status = 'DEAD' and attempts = 8 and finished_at is not null from rush.job where idempotency_key = 'sf-old-dead-board'),
  'and the kind, status, attempts and timestamps stay');
select extensions.is((select count(*) from rush.command_receipts where command_id = 'c3000000-0000-4000-8000-000000000001'), 0::bigint, 'a receipt older than 30 days is deleted');
select extensions.is((select count(*) from rush.command_receipts where command_id = 'c3000000-0000-4000-8000-000000000002'), 1::bigint, 'a recent receipt is kept');
select pg_temp.act_as(pg_temp.u(3));
select extensions.is((pg_temp.err(format($q$select rush.cmd_job_retry(%L, 'c2000000-0000-4000-8000-000000000011')$q$, pg_temp.cid(70))))[1], 'P0001',
  'a scrubbed board message cannot be retried: there is nothing left to send');
select extensions.is((rush.cmd_job_retry(pg_temp.cid(71), 'c2000000-0000-4000-8000-000000000014')) ->> 'status', 'QUEUED',
  'a scrubbed mail job can, because it is rebuilt from its ledger row');

-- ------------------------------------------------------ 8. rollout shims
reset role;
insert into rush.notification_outbox (id, cycle_id, application_id, recipient, template_key, template_version, idempotency_key)
values ('sf-note', 'sf-open', 'sf-app1', 'sfa1@example.invalid', 'APPLICATION_RECEIVED', 1, 'sf-note-key');
select extensions.is((select count(*) from rush.job where idempotency_key = 'sf-note-key'), 1::bigint, 'a ledger row queues exactly one job');
select pg_temp.act_service();
set local role service_role;
select extensions.is(rush.claim_notification('sf-note'), null::jsonb, 'the old build''s claim_notification answers "not due", so it sends nothing');
select extensions.is(rush.complete_notification('sf-note', true, 'provider', null, false), 'PENDING', 'complete_notification reports the ledger status and writes nothing');
reset role;
select extensions.is((select status from rush.notification_outbox where id = 'sf-note'), 'PENDING', 'the ledger row is unchanged');
select extensions.is((select count(*) from rush.job where idempotency_key = 'sf-note-key'), 1::bigint, 'and no second job was created');
select extensions.ok(
  not has_function_privilege('authenticated', 'rush.claim_notification(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.complete_notification(text,boolean,text,text,boolean)', 'EXECUTE')
  and has_function_privilege('service_role', 'rush.claim_notification(text)', 'EXECUTE'),
  'the shims stay service-role only');
select pg_temp.act_as(pg_temp.u(3));
set local role authenticated;
select extensions.is((pg_temp.err($q$select rush.claim_notification('sf-note')$q$))[1], '42501', 'a signed-in user cannot call the shim');
reset role;

-- ------------------------------------------------ 9. idempotency key reuse
select pg_temp.act_as(pg_temp.u(3));
create function pg_temp.form(p_title text default 'Pizza') returns jsonb language sql as $$
  select jsonb_build_object('kind', 'PURCHASE', 'title', p_title, 'category', 'EVENTS', 'amountCents', 1200,
    'spentOn', null, 'receiptUrl', '', 'notes', '');
$$;
create temp table sf_budget as select rush.cmd_budget_submit(pg_temp.cid(80), 0, null, pg_temp.form()) as r;
select extensions.is((select length(input_hash) from rush.command_receipts where command_id = pg_temp.cid(80)), 64, 'a command stores a hash of its input');
select extensions.is(rush.cmd_budget_submit(pg_temp.cid(80), 0, null, pg_temp.form()), (select r from sf_budget), 'the same id with the same input replays the first result');
select extensions.is(
  (pg_temp.err(format($q$select rush.cmd_budget_submit(%L, 0, null, %L::jsonb)$q$, pg_temp.cid(80), pg_temp.form('Something else'))))[1:2],
  array['22023', 'idempotency key reused with a different request'], 'the same id with different input is refused');
select extensions.is((select count(*) from rush.budget_requests where requester_id = pg_temp.u(3)), 1::bigint, 'and nothing ran twice');
select extensions.is(
  (pg_temp.err(format($q$select rush.cmd_decision_record(%L, 'sf-app1', 'OFFER', 'reason')$q$, pg_temp.cid(80))))[2],
  'command id already used for a different command', 'the existing different-command check still fires first');
select extensions.is(
  (select count(*) from rush.event_log where command_id = pg_temp.cid(80)), 1::bigint, 'one event for the one real run');
reset role;
select pg_temp.act_as(pg_temp.u(3));
select extensions.is(rush.kernel_begin(pg_temp.cid(81), 'sf.direct', rush.kernel_input_hash('[1]'::jsonb)), null::jsonb, 'kernel_begin accepts an input hash');
select extensions.is((pg_temp.err(format($q$select rush.kernel_begin(%L, 'sf.direct', rush.kernel_input_hash('[2]'::jsonb))$q$, pg_temp.cid(81))))[1], '22023',
  'and refuses a different hash on a second begin');
select extensions.is(rush.kernel_begin(pg_temp.cid(81), 'sf.direct'), '{}'::jsonb, 'a caller that passes no hash is not checked (stored result replays)');

select * from extensions.finish();
rollback;
