begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(80);

-- Fixtures: one user per role plus an outsider and an inactive Board member.
insert into auth.users(id, email, raw_user_meta_data) values
  ('ee000000-0000-4000-8000-000000000001', 'k-owner@example.invalid', '{"display_name":"Kernel owner"}'::jsonb),
  ('ee000000-0000-4000-8000-000000000002', 'k-board@example.invalid', '{"display_name":"Kernel board"}'::jsonb),
  ('ee000000-0000-4000-8000-000000000003', 'k-panel@example.invalid', '{"display_name":"Kernel panel"}'::jsonb),
  ('ee000000-0000-4000-8000-000000000004', 'k-member@example.invalid', '{"display_name":"Kernel member"}'::jsonb),
  ('ee000000-0000-4000-8000-000000000005', 'k-committee@example.invalid', '{"display_name":"Kernel committee"}'::jsonb),
  ('ee000000-0000-4000-8000-000000000006', 'k-outsider@example.invalid', '{"display_name":"Kernel outsider"}'::jsonb),
  ('ee000000-0000-4000-8000-000000000007', 'k-inactive@example.invalid', '{"display_name":"Kernel inactive board"}'::jsonb);
insert into rush.auth_identities(issuer, subject, app_user_id)
  select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles
  where id::text like 'ee000000-%'
  on conflict (issuer, subject) do nothing;

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values
  ('ee000000-0000-4000-8000-000000000011', 'Kernel open cycle', 'OPEN'),
  ('ee000000-0000-4000-8000-000000000012', 'Kernel closed cycle', 'CLOSED');
insert into rush.memberships(user_id, cycle_id, role, active) values
  ('ee000000-0000-4000-8000-000000000001', 'ee000000-0000-4000-8000-000000000011', 'OWNER', true),
  ('ee000000-0000-4000-8000-000000000002', 'ee000000-0000-4000-8000-000000000011', 'BOARD', true),
  ('ee000000-0000-4000-8000-000000000003', 'ee000000-0000-4000-8000-000000000011', 'PANEL', true),
  ('ee000000-0000-4000-8000-000000000004', 'ee000000-0000-4000-8000-000000000011', 'MEMBER', true),
  ('ee000000-0000-4000-8000-000000000005', 'ee000000-0000-4000-8000-000000000011', 'RECRUITMENT_COMMITTEE', true),
  ('ee000000-0000-4000-8000-000000000001', 'ee000000-0000-4000-8000-000000000012', 'OWNER', true),
  ('ee000000-0000-4000-8000-000000000002', 'ee000000-0000-4000-8000-000000000012', 'BOARD', true),
  ('ee000000-0000-4000-8000-000000000003', 'ee000000-0000-4000-8000-000000000012', 'PANEL', true),
  ('ee000000-0000-4000-8000-000000000004', 'ee000000-0000-4000-8000-000000000012', 'MEMBER', true),
  ('ee000000-0000-4000-8000-000000000005', 'ee000000-0000-4000-8000-000000000012', 'RECRUITMENT_COMMITTEE', true);
insert into rush.memberships(user_id, cycle_id, role, active, revoked_at) values
  ('ee000000-0000-4000-8000-000000000007', 'ee000000-0000-4000-8000-000000000011', 'BOARD', false, now());

insert into rush.pnms(id, name, contact, normalized_contact, uniqname) values
  ('ee000000-0000-4000-8000-000000000021', 'Kernel Applicant', 'kernelapp@umich.edu', 'kernelapp@umich.edu', 'kernelapp');
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at) values
  ('ee000000-0000-4000-8000-000000000031', 'ee000000-0000-4000-8000-000000000021', 'ee000000-0000-4000-8000-000000000011', 'SUBMITTED', now());
insert into rush.rounds(id, cycle_id, kind, name, status, weight) values
  ('ee000000-0000-4000-8000-000000000051', 'ee000000-0000-4000-8000-000000000012', 'GROUP_CASE', 'Kernel round', 'PUBLISHED', 40);
insert into rush.events(id, cycle_id, name, status, starts_at, ends_at, checkin_opens_at, checkin_closes_at, checkin_token_digest) values
  ('ee000000-0000-4000-8000-000000000041', 'ee000000-0000-4000-8000-000000000011', 'Kernel event', 'PUBLISHED',
   now() + interval '1 day', now() + interval '2 days', now() + interval '1 day', now() + interval '2 days', 'kernel-digest');

-- The TS side of the parity test: ROLE_PERMISSIONS and the closed-cycle rule from
-- src/lib/authorization.ts, copied verbatim as data.
create function pg_temp.ts_allows(role_name text, capability text, cycle_closed boolean)
returns boolean language sql immutable as $$
  select case
    when role_name = 'RECRUITMENT_COMMITTEE' then capability in ('WORKSPACE_ACCESS', 'RECRUITMENT_OPERATIONS') and not cycle_closed
    when role_name = 'MEMBER' then capability = 'WORKSPACE_ACCESS'
    when role_name = 'BOARD' then capability in ('WORKSPACE_ACCESS', 'RECRUITMENT_OPERATIONS', 'MANAGE_CYCLE', 'EXPORT')
    when role_name = 'PANEL' then capability in ('WORKSPACE_ACCESS', 'HASH_PANEL_ACCESS', 'DECIDE', 'RELEASE')
    when role_name = 'OWNER' then true
    else false
  end;
$$;
create function pg_temp.mismatches(role_name text)
returns bigint language sql stable as $$
  select count(*) from (values ('ee000000-0000-4000-8000-000000000011', false), ('ee000000-0000-4000-8000-000000000012', true)) c(cycle_id, closed)
  cross join unnest(array['WORKSPACE_ACCESS', 'RECRUITMENT_OPERATIONS', 'MANAGE_CYCLE', 'MANAGE_MEMBERSHIPS', 'HASH_PANEL_ACCESS', 'DECIDE', 'RELEASE', 'EXPORT']) cap
  where rush.authz_has(cap, c.cycle_id) is distinct from pg_temp.ts_allows(role_name, cap, c.closed);
$$;

-- ------------------------------------------------------------ schema shape
select extensions.ok(
  (select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
   where oid in ('rush.event_log'::regclass, 'rush.command_receipts'::regclass, 'rush.job'::regclass, 'rush.authz_capability'::regclass)),
  'kernel tables have row level security enabled and forced'
);
select extensions.is(
  (select count(*)::int from pg_proc p
   where p.pronamespace = 'rush'::regnamespace
     and p.proname in ('kernel_begin', 'kernel_finish', 'kernel_emit', 'job_enqueue', 'job_claim', 'job_complete', 'job_fail',
                       'job_health', 'authz_has', 'authz_has_any', 'authz_require', 'my_capabilities')
     and p.prosecdef and p.proconfig @> array['search_path=""']
     and not has_function_privilege('anon', p.oid, 'EXECUTE')),
  12,
  'every kernel function is a hardened definer closed to anon'
);
select extensions.ok(
  not has_function_privilege('authenticated', 'rush.kernel_begin(uuid,text,text)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.kernel_emit(uuid,text,text,text,text,jsonb,text,text)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.job_claim(text[],integer,integer)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.job_complete(uuid,uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.job_fail(uuid,text,interval,uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.job_enqueue(text,jsonb,timestamptz,text,integer,bigint)', 'EXECUTE')
    and has_function_privilege('service_role', 'rush.job_claim(text[],integer,integer)', 'EXECUTE')
    and has_function_privilege('service_role', 'rush.job_complete(uuid,uuid)', 'EXECUTE'),
  'only the service role may drive commands, claim, complete or fail jobs'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'rush.job', 'SELECT')
    and not has_table_privilege('authenticated', 'rush.command_receipts', 'SELECT')
    and not has_table_privilege('authenticated', 'rush.event_log', 'INSERT')
    and not has_table_privilege('service_role', 'rush.event_log', 'UPDATE')
    and not has_table_privilege('service_role', 'rush.event_log', 'DELETE')
    and not has_table_privilege('service_role', 'rush.event_log', 'TRUNCATE'),
  'kernel tables expose no direct reads or writes beyond read-only event_log for signed-in users'
);

-- --------------------------------------------------------------- event log
set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000001","role":"authenticated"}';

select extensions.ok(
  rush.kernel_emit('ee100000-0000-4000-8000-000000000001', 'test.command', 'application', 'ee000000-0000-4000-8000-000000000031',
    'application.touched', '{"n":1}'::jsonb, 'ee000000-0000-4000-8000-000000000011', 'req-1') > 0,
  'kernel_emit returns an event id'
);
select extensions.is(
  (select actor_id from rush.event_log where command_id = 'ee100000-0000-4000-8000-000000000001'),
  'ee000000-0000-4000-8000-000000000001'::uuid,
  'the actor comes from the session'
);
select extensions.is(
  (select event_type || '/' || aggregate_type || '/' || request_id from rush.event_log where command_id = 'ee100000-0000-4000-8000-000000000001'),
  'application.touched/application/req-1',
  'the event row stores type, aggregate and request id'
);
select extensions.throws_ok(
  $$update rush.event_log set event_type = 'x' where command_id = 'ee100000-0000-4000-8000-000000000001'$$,
  '42501', 'event_log is append-only', 'event_log rows cannot be updated'
);
select extensions.throws_ok(
  $$delete from rush.event_log where command_id = 'ee100000-0000-4000-8000-000000000001'$$,
  '42501', 'event_log is append-only', 'event_log rows cannot be deleted'
);
select extensions.throws_ok(
  $$truncate rush.event_log cascade$$,
  '42501', 'event_log is append-only', 'event_log cannot be truncated, even with cascade (job references it)'
);
select extensions.throws_ok(
  $$select rush.kernel_emit(null, null, 'application', 'x', 'bad', '[1]'::jsonb)$$,
  '23514', null, 'event data must be a JSON object'
);
select extensions.throws_ok(
  $$select rush.kernel_emit(null, null, 'application', 'x', 'big', jsonb_build_object('blob', repeat('x', 9000)))$$,
  '23514', null, 'event data is size-bounded'
);
select extensions.is(
  (select count(*)::int from pg_indexes where schemaname = 'rush' and tablename = 'event_log'
     and indexname in ('event_log_aggregate_idx', 'event_log_command_idx')),
  2,
  'aggregate timeline and command lookups are indexed'
);

-- Board read access: Owner reads the cycle's events, Member does not.
set local role authenticated;
select extensions.is(
  (select count(*)::int from rush.event_log where cycle_id = 'ee000000-0000-4000-8000-000000000011'),
  1,
  'an Owner reads the cycle event log'
);
set local role postgres;
set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000004","role":"authenticated"}';
set local role authenticated;
select extensions.is(
  (select count(*)::int from rush.event_log),
  0,
  'a plain Member reads no events'
);
set local role postgres;

-- --------------------------------------------------------- command receipts
set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000001","role":"authenticated"}';

select extensions.is(rush.kernel_begin('ee200000-0000-4000-8000-000000000001', 'budget.approve'), null::jsonb, 'a new command id begins with no stored result');
select extensions.lives_ok(
  $$select rush.kernel_finish('ee200000-0000-4000-8000-000000000001', '{"ok":true,"id":"abc"}'::jsonb)$$,
  'kernel_finish stores the result'
);
select extensions.is(
  rush.kernel_begin('ee200000-0000-4000-8000-000000000001', 'budget.approve'),
  '{"ok":true,"id":"abc"}'::jsonb,
  'a repeat of the same command returns the stored result'
);
select extensions.throws_ok(
  $$select rush.kernel_begin('ee200000-0000-4000-8000-000000000001', 'budget.reject')$$,
  '22023', 'command id already used for a different command', 'reusing a command id for another command raises'
);
select extensions.is(
  (select count(*)::int from rush.command_receipts where command_id = 'ee200000-0000-4000-8000-000000000001'),
  1,
  'a replay does not write a second receipt'
);
select extensions.throws_ok(
  $$select rush.kernel_finish('ee200000-0000-4000-8000-000000000099', '{}'::jsonb)$$,
  '55000', 'command was not started', 'finishing a command that never began raises'
);

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.is(
  rush.kernel_begin('ee200000-0000-4000-8000-000000000001', 'budget.approve'), null::jsonb,
  'the receipt key includes the actor, so another actor starts fresh'
);

set local "request.jwt.claims" = '{}';
set local "request.jwt.claim.sub" = '';
select extensions.throws_ok(
  $$select rush.kernel_begin('ee200000-0000-4000-8000-000000000002', 'budget.approve')$$,
  '42501', 'sign in required', 'a command needs a signed-in actor'
);

-- --------------------------------------------------------------------- jobs
select extensions.ok(
  (select count(*) = 0 from rush.job),
  'no jobs exist before the test enqueues any'
);
create temp table jobs_under_test (name text primary key, id uuid);
grant all on jobs_under_test to public;

insert into jobs_under_test select 'due', rush.job_enqueue('echo', '{"n":1}'::jsonb, now() - interval '10 minutes', 'k-due');
insert into jobs_under_test select 'future', rush.job_enqueue('echo', '{}'::jsonb, now() + interval '1 hour', 'k-future');
insert into jobs_under_test select 'single', rush.job_enqueue('mail', '{}'::jsonb, now() - interval '9 minutes', 'k-single', 1);
insert into jobs_under_test select 'dup', rush.job_enqueue('echo', '{"n":2}'::jsonb, now(), 'k-due');

select extensions.is(
  (select id from jobs_under_test where name = 'dup'), (select id from jobs_under_test where name = 'due'),
  'enqueue with an existing idempotency key returns the original job'
);
select extensions.is((select count(*)::int from rush.job), 3, 'the duplicate did not create a job');

select extensions.is(
  (select count(*)::int from rush.job_claim(array['mail'], 10, 60)), 1,
  'the kind filter claims only matching due jobs'
);
select extensions.is(
  (select status::text || '/' || attempts from rush.job where idempotency_key = 'k-single'), 'RUNNING/1',
  'a claimed job is RUNNING with attempts incremented'
);
select extensions.is(
  (select count(*)::int from rush.job_claim(null, 10, 60)), 1,
  'claim skips future jobs and jobs already leased'
);
select extensions.is(
  (select count(*)::int from rush.job_claim(null, 10, 60)), 0,
  'a live lease is not claimed twice'
);

-- Lease expiry: the retryable job is reclaimed, the single-attempt job goes DEAD.
update rush.job set lease_until = now() - interval '1 minute' where status = 'RUNNING';
select extensions.is(
  (select count(*)::int from rush.job_claim(null, 10, 60)), 1,
  'an expired lease is reclaimed'
);
select extensions.is(
  (select status::text || '/' || attempts from rush.job where idempotency_key = 'k-due'), 'RUNNING/2',
  'the reclaimed job counts a second attempt'
);
select extensions.is(
  (select status::text from rush.job where idempotency_key = 'k-single'), 'DEAD',
  'an expired lease on the final attempt moves the job to DEAD instead of staying stuck'
);
select extensions.ok(
  (select last_error like '%lease expired%' and lease_until is null and finished_at is not null from rush.job where idempotency_key = 'k-single'),
  'the DEAD job records why and drops its lease'
);

-- Fail, retry, complete, stale tokens.
select extensions.is(
  rush.job_complete((select id from jobs_under_test where name = 'due'), gen_random_uuid()), false,
  'a stale lease token cannot complete a job'
);
select extensions.is(
  rush.job_fail((select id from jobs_under_test where name = 'due'), 'smtp timeout', interval '5 minutes',
    (select lease_token from rush.job where idempotency_key = 'k-due')),
  'QUEUED'::rush.job_status,
  'a failure with attempts left re-queues the job'
);
select extensions.ok(
  (select run_at > now() + interval '4 minutes' and last_error = 'smtp timeout' and lease_until is null from rush.job where idempotency_key = 'k-due'),
  'the retry is delayed by retry_after and keeps the error'
);
update rush.job set run_at = now() - interval '1 minute', max_attempts = 3 where idempotency_key = 'k-due';
select extensions.is((select count(*)::int from rush.job_claim(null, 10, 60)), 1, 'the retried job is claimed again');
select extensions.is(
  (select status::text from rush.job where idempotency_key = 'k-due'), 'RUNNING',
  'the job is running on its third claim'
);
select extensions.is(
  rush.job_fail((select id from jobs_under_test where name = 'due'), 'still failing', interval '1 minute'),
  'DEAD'::rush.job_status,
  'a failure on the final attempt moves the job to DEAD'
);
select extensions.is(
  rush.job_complete((select id from jobs_under_test where name = 'due')), false,
  'a DEAD job cannot be completed'
);

insert into jobs_under_test select 'ok', rush.job_enqueue('echo', '{}'::jsonb, now() - interval '1 minute', 'k-ok');
create temp table claimed as select * from rush.job_claim(array['echo'], 5, 60);
select extensions.is((select count(*)::int from claimed), 1, 'only the new echo job is due');
select extensions.is(
  rush.job_complete((select id from claimed), (select lease_token from claimed)), true,
  'the lease holder completes the job'
);
select extensions.is(
  (select status::text from rush.job where idempotency_key = 'k-ok'), 'DONE', 'a completed job is DONE'
);

-- Claim honours the batch limit and order.
insert into rush.job (kind, run_at, idempotency_key)
  select 'bulk', now() - interval '1 hour' + (g * interval '1 second'), 'bulk-' || g from generate_series(1, 5) g;
select extensions.is(
  (select array_agg(idempotency_key order by idempotency_key) from rush.job_claim(array['bulk'], 2, 60)),
  array['bulk-1', 'bulk-2'],
  'claim honours the limit and takes the oldest due jobs first'
);
select extensions.throws_ok(
  $$select * from rush.job_claim(null, 0, 60)$$, '22023', 'invalid claim limits', 'claim rejects a zero limit'
);

set local "request.jwt.claims" = '{"role":"service_role"}';
-- Health: 3 bulk queued (due 1h ago) are overdue; 2 bulk running; 1 DEAD x2; future queued.
update rush.job set lease_until = now() - interval '1 minute' where idempotency_key = 'bulk-1';
select extensions.is(
  (select queued::text || '/' || running || '/' || overdue || '/' || dead from rush.job_health()),
  '4/2/4/2',
  'job_health counts queued, running, overdue (incl. expired lease) and dead'
);
select extensions.ok(
  (select oldest_overdue_age > interval '59 minutes' and oldest_overdue_age < interval '61 minutes' from rush.job_health()),
  'job_health reports the age of the oldest overdue job'
);

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000004","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select * from rush.job_health()$$, '42501', 'board access required', 'a plain Member cannot read job health');
select extensions.throws_ok($$select * from rush.job_claim(null, 1, 60)$$, '42501', null, 'a signed-in user cannot claim jobs');
select extensions.throws_ok($$select count(*) from rush.job$$, '42501', null, 'a signed-in user cannot read the job table');
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.is((select dead from rush.job_health()), 0::bigint, 'a Board member reads job health, but not cycle-less jobs');
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
select extensions.is((select dead from rush.job_health()), 2::bigint, 'a current Owner also counts cycle-less jobs');
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000007';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000007","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select * from rush.job_health()$$, '42501', 'board access required', 'a revoked Board member cannot read job health');
set local role postgres;

set local "request.jwt.claims" = '{"role":"service_role"}';
set local "request.jwt.claim.sub" = '';
set local role service_role;
select extensions.is((select dead from rush.job_health()), 2::bigint, 'the service role reads job health');
set local role postgres;

-- ------------------------------------------------------------ capabilities
select extensions.is(
  (select count(*)::int from rush.authz_capability), 19,
  'the capability table holds the 19 role/capability pairs from authorization.ts'
);

-- Parity: one assertion per role, every capability, open and closed cycle.
set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
select extensions.is(pg_temp.mismatches('OWNER'), 0::bigint, 'OWNER: authz_has agrees with authorization.ts for every capability');
select extensions.is(rush.my_capabilities('ee000000-0000-4000-8000-000000000011'),
  array['DECIDE', 'EXPORT', 'HASH_PANEL_ACCESS', 'MANAGE_CYCLE', 'MANAGE_MEMBERSHIPS', 'RECRUITMENT_OPERATIONS', 'RELEASE', 'WORKSPACE_ACCESS'],
  'OWNER holds all eight capabilities');
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.is(pg_temp.mismatches('BOARD'), 0::bigint, 'BOARD: authz_has agrees with authorization.ts for every capability');
select extensions.is(
  (select count(*)::int from (values ('ee000000-0000-4000-8000-000000000011'), ('ee000000-0000-4000-8000-000000000012')) c(id)
   where rush.authz_has('MANAGE_CYCLE', c.id) is distinct from rush.has_cycle_role(c.id, array['BOARD', 'OWNER']::rush.member_role[])),
  0,
  'BOARD: MANAGE_CYCLE matches has_cycle_role(BOARD, OWNER)'
);
select extensions.is(
  (select count(*)::int from (values ('ee000000-0000-4000-8000-000000000011'), ('ee000000-0000-4000-8000-000000000012')) c(id)
   where rush.authz_has('RECRUITMENT_OPERATIONS', c.id) is distinct from rush.has_cycle_capability(c.id, 'APPLICANT_OPERATIONS')),
  0,
  'BOARD: RECRUITMENT_OPERATIONS matches has_cycle_capability(APPLICANT_OPERATIONS)'
);
select extensions.is(rush.my_capabilities('ee000000-0000-4000-8000-000000000012'),
  array['EXPORT', 'MANAGE_CYCLE', 'RECRUITMENT_OPERATIONS', 'WORKSPACE_ACCESS'], 'BOARD capabilities in a closed cycle');
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000003';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000003","role":"authenticated"}';
set local role authenticated;
select extensions.is(pg_temp.mismatches('PANEL'), 0::bigint, 'PANEL: authz_has agrees with authorization.ts for every capability');
select extensions.is(
  (select count(*)::int from (values ('ee000000-0000-4000-8000-000000000011'), ('ee000000-0000-4000-8000-000000000012')) c(id)
   where rush.authz_has('DECIDE', c.id) is distinct from rush.has_cycle_role(c.id, array['PANEL', 'OWNER']::rush.member_role[])),
  0,
  'PANEL: DECIDE matches has_cycle_role(PANEL, OWNER)'
);
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000004","role":"authenticated"}';
set local role authenticated;
select extensions.is(pg_temp.mismatches('MEMBER'), 0::bigint, 'MEMBER: authz_has agrees with authorization.ts for every capability');
select extensions.is(rush.my_capabilities('ee000000-0000-4000-8000-000000000011'), array['WORKSPACE_ACCESS'], 'MEMBER holds only WORKSPACE_ACCESS');
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000005';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000005","role":"authenticated"}';
set local role authenticated;
select extensions.is(pg_temp.mismatches('RECRUITMENT_COMMITTEE'), 0::bigint, 'RECRUITMENT_COMMITTEE: authz_has agrees with authorization.ts for every capability');
select extensions.is(
  (select count(*)::int from (values ('ee000000-0000-4000-8000-000000000011'), ('ee000000-0000-4000-8000-000000000012')) c(id)
   where rush.authz_has('RECRUITMENT_OPERATIONS', c.id) is distinct from rush.has_cycle_capability(c.id, 'APPLICANT_OPERATIONS')),
  0,
  'RECRUITMENT_COMMITTEE: RECRUITMENT_OPERATIONS matches has_cycle_capability, including the closed-cycle cutoff'
);
select extensions.is(rush.my_capabilities('ee000000-0000-4000-8000-000000000011'),
  array['RECRUITMENT_OPERATIONS', 'WORKSPACE_ACCESS'], 'committee capabilities in an open cycle');
select extensions.is(rush.my_capabilities('ee000000-0000-4000-8000-000000000012'), '{}'::text[], 'committee holds nothing in a closed cycle');
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000006';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000006","role":"authenticated"}';
set local role authenticated;
select extensions.is(
  (select count(*)::int from (values ('ee000000-0000-4000-8000-000000000011'), ('ee000000-0000-4000-8000-000000000012')) c(id), unnest(array['WORKSPACE_ACCESS', 'MANAGE_CYCLE']) cap
   where rush.authz_has(cap, c.id)),
  0,
  'a user with no membership holds no capability'
);
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000007';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000007","role":"authenticated"}';
set local role authenticated;
select extensions.is(rush.authz_has('MANAGE_CYCLE', 'ee000000-0000-4000-8000-000000000011'), false, 'an inactive membership grants nothing');
set local role postgres;

-- authz_require derives the cycle from the resource row.
set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.is(rush.authz_require('MANAGE_CYCLE', 'application', 'ee000000-0000-4000-8000-000000000031'),
  'ee000000-0000-4000-8000-000000000011', 'authz_require resolves an application to its cycle');
select extensions.is(rush.authz_require('MANAGE_CYCLE', 'round', 'ee000000-0000-4000-8000-000000000051'),
  'ee000000-0000-4000-8000-000000000012', 'authz_require resolves a round to its cycle');
select extensions.is(rush.authz_require('MANAGE_CYCLE', 'event', 'ee000000-0000-4000-8000-000000000041'),
  'ee000000-0000-4000-8000-000000000011', 'authz_require resolves an event to its cycle');
select extensions.is(rush.authz_require('MANAGE_CYCLE', 'cycle', 'ee000000-0000-4000-8000-000000000011'),
  'ee000000-0000-4000-8000-000000000011', 'authz_require accepts a cycle');
select extensions.throws_ok($$select rush.authz_require('DECIDE', 'application', 'ee000000-0000-4000-8000-000000000031')$$,
  '42501', 'forbidden', 'authz_require denies a capability the role lacks');
select extensions.throws_ok($$select rush.authz_require('MANAGE_CYCLE', 'budget_request', 'x')$$,
  '42501', 'forbidden', 'authz_require rejects an unsupported resource kind');
select extensions.throws_ok($$select rush.authz_require('MANAGE_CYCLE', 'application', 'missing')$$,
  '42501', 'forbidden', 'authz_require does not reveal missing resources');
set local role postgres;

set local "request.jwt.claim.sub" = 'ee000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"ee000000-0000-4000-8000-000000000004","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.authz_require('MANAGE_CYCLE', 'round', 'ee000000-0000-4000-8000-000000000051')$$,
  '42501', 'forbidden', 'a Member is denied through the resource-derived cycle');
set local role postgres;

select * from extensions.finish();
rollback;
