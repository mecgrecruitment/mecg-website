begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.no_plan();

-- Fixtures ------------------------------------------------------------------
insert into auth.users(id, email, raw_user_meta_data) values
  ('ef000000-0000-4000-8000-000000000001', 'jm-owner@example.invalid', '{"display_name":"Jobs owner"}'::jsonb),
  ('ef000000-0000-4000-8000-000000000002', 'jm-board@example.invalid', '{"display_name":"Jobs board"}'::jsonb),
  ('ef000000-0000-4000-8000-000000000003', 'jm-member@example.invalid', '{"display_name":"Jobs member"}'::jsonb),
  ('ef000000-0000-4000-8000-000000000004', 'jm-applicant@example.invalid', '{"display_name":"Jobs applicant"}'::jsonb),
  ('ef000000-0000-4000-8000-000000000005', 'jm-other-board@example.invalid', '{"display_name":"Other board"}'::jsonb);
insert into rush.auth_identities(issuer, subject, app_user_id)
  select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles
  where id::text like 'ef000000-%'
  on conflict (issuer, subject) do nothing;

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status, opens_at, closes_at) values
  ('ef000000-0000-4000-8000-000000000011', 'Jobs open cycle', 'OPEN', now() - interval '1 day', now() + interval '1 day'),
  ('ef000000-0000-4000-8000-000000000012', 'Jobs other cycle', 'CLOSED', null, null);
insert into rush.memberships(user_id, cycle_id, role, active) values
  ('ef000000-0000-4000-8000-000000000001', 'ef000000-0000-4000-8000-000000000011', 'OWNER', true),
  ('ef000000-0000-4000-8000-000000000002', 'ef000000-0000-4000-8000-000000000011', 'BOARD', true),
  ('ef000000-0000-4000-8000-000000000003', 'ef000000-0000-4000-8000-000000000011', 'MEMBER', true),
  ('ef000000-0000-4000-8000-000000000005', 'ef000000-0000-4000-8000-000000000012', 'BOARD', true);

insert into storage.buckets (id, name) values ('resumes', 'resumes') on conflict (id) do nothing;
insert into storage.objects (bucket_id, name)
values ('resumes', 'ef000000-0000-4000-8000-000000000004/ef000000-0000-4000-8000-000000000011/ef000000-0000-4000-8000-0000000000a1.pdf');
insert into rush.application_documents(owner_user_id, cycle_id, kind, object_path, original_filename, declared_size, verified_size, sha256, page_count, status, ready_at)
values ('ef000000-0000-4000-8000-000000000004', 'ef000000-0000-4000-8000-000000000011', 'RESUME', 'ef000000-0000-4000-8000-000000000004/ef000000-0000-4000-8000-000000000011/ef000000-0000-4000-8000-0000000000a1.pdf', 'resume.pdf', 1000, 1000, repeat('a', 64), 1, 'READY', now());

create function pg_temp.as_user(p_user text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user, true);
  perform set_config('request.jwt.claims',
    json_build_object('iss', 'http://127.0.0.1:54321/auth/v1', 'sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end;
$$;
grant execute on function pg_temp.as_user(text), pg_temp.as_service() to authenticated, service_role;

-- Schema shape and grants ----------------------------------------------------
select extensions.ok(
  not has_function_privilege('authenticated', 'rush.job_dead(uuid,text,uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.job_requeue(uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.job_drain_record(timestamptz,integer,integer,integer,integer,integer,text)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.notification_mail_context(text)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.enqueue_reminders()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.job_drain_ping()', 'EXECUTE')
    and not has_function_privilege('service_role', 'rush.job_drain_ping()', 'EXECUTE')
    and has_function_privilege('service_role', 'rush.job_dead(uuid,text,uuid)', 'EXECUTE')
    and has_function_privilege('service_role', 'rush.enqueue_reminders()', 'EXECUTE'),
  'queue internals and the drain ping are closed to signed-in users'
);
select extensions.ok(
  has_function_privilege('authenticated', 'rush.cmd_job_retry(uuid,uuid)', 'EXECUTE')
    and has_function_privilege('authenticated', 'rush.cmd_submit_application(uuid,uuid,text,text,text,text,text,text,text,text,text,jsonb,boolean,text,text,text,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'rush.cmd_job_retry(uuid,uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'rush.cmd_submit_application(uuid,uuid,text,text,text,text,text,text,text,text,text,jsonb,boolean,text,text,text,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'rush.cmd_send_board_message(uuid,text,text[],text,text)', 'EXECUTE'),
  'commands are callable by signed-in users and not by anon'
);
select extensions.ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
   from pg_proc p where p.pronamespace = 'rush'::regnamespace
     and p.proname in ('cmd_job_retry', 'cmd_submit_application', 'cmd_send_board_message', 'job_dead', 'job_requeue',
                       'job_drain_record', 'job_dead_list', 'enqueue_reminders', 'notification_mail_context',
                       'job_drain_ping', 'notification_outbox_enqueue', 'job_mirror_notification')),
  'every new function is a hardened definer'
);

-- Enqueue in the same transaction ---------------------------------------------------
insert into rush.pnms(id, name, contact, normalized_contact, uniqname, auth_user_id) values
  ('ef000000-0000-4000-8000-000000000021', 'Ledger Applicant', 'ledger@umich.edu', 'ledger@umich.edu', 'ledger', null);
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at) values
  ('ef000000-0000-4000-8000-000000000031', 'ef000000-0000-4000-8000-000000000021', 'ef000000-0000-4000-8000-000000000011', 'SUBMITTED', now());

savepoint before_ledger;
insert into rush.notification_outbox(id, cycle_id, application_id, recipient, template_key, template_version, idempotency_key)
values ('ef-ledger-rollback', 'ef000000-0000-4000-8000-000000000011', 'ef000000-0000-4000-8000-000000000031',
        'ledger@umich.edu', 'APPLICATION_RECEIVED', 1, 'application-received:ef-ledger-rollback');
select extensions.is(
  (select count(*)::int from rush.job where idempotency_key = 'application-received:ef-ledger-rollback'), 1,
  'a ledger row gets its job in the same transaction'
);
select extensions.is(
  (select kind || '/' || (payload->>'notification_id') || '/' || (payload->>'cycle_id') || '/' || max_attempts from rush.job where idempotency_key = 'application-received:ef-ledger-rollback'),
  'mail.application_receipt/ef-ledger-rollback/ef000000-0000-4000-8000-000000000011/8',
  'the job names its kind, ledger row and cycle, and allows eight attempts'
);
rollback to savepoint before_ledger;
select extensions.is(
  (select count(*)::int from rush.job where idempotency_key = 'application-received:ef-ledger-rollback')
    + (select count(*)::int from rush.notification_outbox where id = 'ef-ledger-rollback'),
  0,
  'rolling the business write back leaves neither a ledger row nor a job'
);

select extensions.is(rush.mail_job_kind('DECISION_RELEASED'), 'mail.decision', 'decision mail has its own kind');
select extensions.is(rush.mail_job_kind('EVENT_CANCELLED'), 'mail.event_cancelled', 'event cancellation has its own kind');
select extensions.is(rush.mail_job_kind('SPEED_DATING_INVITATION'), 'mail.speed_dating_invitation', 'invitation has its own kind');
select extensions.is(rush.mail_job_kind('EVALUATION_ASSIGNED'), 'mail.evaluation_assigned', 'assignment has its own kind');
select extensions.is(
  (select count(*)::int from unnest(array['APPLICATION_RECEIVED','DECISION_RELEASED','EVENT_CANCELLED','SPEED_DATING_INVITATION','EVALUATION_ASSIGNED']) t
   where rush.mail_job_kind(t) is null),
  0, 'every template the ledger accepts maps to a job kind'
);

-- Submit as a kernel command ------------------------------------------------
create temporary table jm_results(key text primary key, value jsonb);
grant all on jm_results to authenticated, service_role;

select pg_temp.as_user('ef000000-0000-4000-8000-000000000004');
set local role authenticated;
insert into jm_results values ('draft', rush.save_application_draft_v2('{"name":"Jobs Applicant"}'::jsonb, null, 'ef600000-0000-4000-8000-000000000001', 'ef000000-0000-4000-8000-000000000011'));
select extensions.throws_ok(
  $$select rush.cmd_submit_application('ef100000-0000-4000-8000-000000000009', 'ef200000-0000-4000-8000-0000000000aa', 'ef000000-0000-4000-8000-000000000011',
      'Jobs Applicant', 'jm-applicant@example.invalid', null, null, 'JUNIOR', 'ME', null, 'x', '{}'::jsonb, true, 'jmapplicant', 'Engineering', null, null)$$,
  '40001', 'draft revision conflict', 'a submit with a stale revision is a version conflict carrying the current draft'
);
set local role postgres;
select extensions.is(
  (select count(*)::int from rush.command_receipts where command_id = 'ef100000-0000-4000-8000-000000000009'), 0,
  'a conflict leaves no command receipt, so a corrected retry with the same key runs'
);
set local role authenticated;
insert into jm_results values ('submit1', rush.cmd_submit_application(
  'ef100000-0000-4000-8000-000000000001', (select (value->>'revision')::uuid from jm_results where key = 'draft'), 'ef000000-0000-4000-8000-000000000011',
  'Jobs Applicant', 'jm-applicant@example.invalid', null, null, 'JUNIOR', 'ME', null,
  'ef000000-0000-4000-8000-000000000004/ef000000-0000-4000-8000-000000000011/ef000000-0000-4000-8000-0000000000a1.pdf',
  '{}'::jsonb, true, 'jmapplicant', 'Engineering', null, null));
select extensions.is((select (value->>'submittedNow')::boolean from jm_results where key = 'submit1'), true, 'the first submit is new');
select extensions.is(
  rush.cmd_submit_application(
    'ef100000-0000-4000-8000-000000000001', (select (value->>'revision')::uuid from jm_results where key = 'draft'), 'ef000000-0000-4000-8000-000000000011',
    'Jobs Applicant', 'jm-applicant@example.invalid', null, null, 'JUNIOR', 'ME', null,
    'ef000000-0000-4000-8000-000000000004/ef000000-0000-4000-8000-000000000011/ef000000-0000-4000-8000-0000000000a1.pdf',
    '{}'::jsonb, true, 'jmapplicant', 'Engineering', null, null),
  (select value from jm_results where key = 'submit1'),
  'an interrupted response and retry with the same key returns the same receipt'
);
select extensions.is(
  (select value->>'applicationId' from jm_results where key = 'submit1'),
  (select a.id from rush.applications a join rush.pnms p on p.id = a.pnm_id where p.auth_user_id = 'ef000000-0000-4000-8000-000000000004'),
  'the receipt names the stored application'
);
-- A new key after the commit (a second tab) must not submit again.
select extensions.is(
  (rush.cmd_submit_application(
    'ef100000-0000-4000-8000-000000000002', 'ef200000-0000-4000-8000-0000000000bb', 'ef000000-0000-4000-8000-000000000011',
    'Jobs Applicant', 'jm-applicant@example.invalid', null, null, 'JUNIOR', 'ME', null,
    'ef000000-0000-4000-8000-000000000004/ef000000-0000-4000-8000-000000000011/ef000000-0000-4000-8000-0000000000a1.pdf',
    '{}'::jsonb, true, 'jmapplicant', 'Engineering', null, null)->>'submittedNow')::boolean,
  false,
  'a different key after the commit reports an existing submission'
);
set local role postgres;
select extensions.is(
  (select count(*)::int from rush.applications a join rush.pnms p on p.id = a.pnm_id where p.auth_user_id = 'ef000000-0000-4000-8000-000000000004'),
  1, 'one application after the replays'
);
select extensions.is(
  (select count(*)::int from rush.notification_outbox where application_id = (select value->>'applicationId' from jm_results where key = 'submit1')),
  1, 'one receipt ledger row after the replays'
);
select extensions.is(
  (select count(*)::int from rush.job where idempotency_key = 'application-received:' || (select value->>'applicationId' from jm_results where key = 'submit1')),
  1, 'one receipt job after the replays'
);
select extensions.is(
  (select count(*)::int from rush.event_log where event_type = 'application.submitted' and aggregate_id = (select value->>'applicationId' from jm_results where key = 'submit1')),
  1, 'one application.submitted event'
);
select extensions.is(
  (select (j.source_event_id = e.id) from rush.job j, rush.event_log e
   where j.idempotency_key = 'application-received:' || (select value->>'applicationId' from jm_results where key = 'submit1')
     and e.event_type = 'application.submitted' and e.aggregate_id = (select value->>'applicationId' from jm_results where key = 'submit1')),
  true, 'the receipt job points at the event that created it'
);
select extensions.is(
  (select actor_id from rush.event_log where event_type = 'application.submitted' and cycle_id = 'ef000000-0000-4000-8000-000000000011'),
  'ef000000-0000-4000-8000-000000000004'::uuid, 'the event records the applicant as actor'
);

-- The old entry point is a wrapper over the same command and still returns a conflict as a value.
select pg_temp.as_user('ef000000-0000-4000-8000-000000000003');
set local role authenticated;
select extensions.is(
  rush.submit_application_v2('ef200000-0000-4000-8000-000000000001', 'ef000000-0000-4000-8000-000000000011',
    'Stale', 'jm-member@example.invalid', null, null, 'JUNIOR', 'ME', null, 'x', '{}'::jsonb, true, 'jmstale', 'Engineering', null, null)->>'kind',
  'conflict', 'submit_application_v2 keeps returning a conflict as a value'
);
set local role postgres;

-- Job lifecycle and the ledger mirror --------------------------------------------------
select pg_temp.as_service();
set local role service_role;
update rush.job set run_at = now() - interval '1 minute' where kind = 'mail.application_receipt';
create temporary table jm_claimed as select * from rush.job_claim(array['mail.application_receipt'], 5, 60);
select extensions.is((select count(*)::int from jm_claimed), 1, 'the drain claims the receipt job');
select extensions.is(
  (select o.status || '/' || o.attempt_count from rush.notification_outbox o
   where o.id = (select payload->>'notification_id' from jm_claimed)),
  'PROCESSING/1', 'a claim shows on the ledger row as PROCESSING, attempt 1'
);
select extensions.is(
  rush.job_fail((select id from jm_claimed), 'HTTP_503: provider unavailable', interval '1 minute', (select lease_token from jm_claimed)),
  'QUEUED'::rush.job_status, 'a transient failure goes back to the queue'
);
select extensions.is(
  (select o.status || '/' || o.last_error_category from rush.notification_outbox o where o.id = (select payload->>'notification_id' from jm_claimed)),
  'PENDING/HTTP_503', 'the ledger row is PENDING with the error category, not a raw message'
);
update rush.job set run_at = now() - interval '1 minute' where id = (select id from jm_claimed);
create temporary table jm_claimed2 as select * from rush.job_claim(array['mail.application_receipt'], 5, 60);
select extensions.is(
  rush.notification_record_sent((select payload->>'notification_id' from jm_claimed2), 'provider-123') is null, true,
  'the provider id is recorded'
);
select extensions.is(rush.job_complete((select id from jm_claimed2), (select lease_token from jm_claimed2)), true, 'the handler completes the job');
select extensions.is(
  (select o.status || '/' || o.provider_message_id from rush.notification_outbox o where o.id = (select payload->>'notification_id' from jm_claimed2)),
  'SENT/provider-123', 'completion marks the ledger row SENT with its provider id'
);
select extensions.is(
  rush.notification_mail_context((select payload->>'notification_id' from jm_claimed2)), null::jsonb,
  'the mail context of a sent row is null, so a re-run sends nothing'
);
set local role postgres;

-- DEAD after exhaustion (lease expiry on the final attempt) and on a permanent failure.
select pg_temp.as_service();
set local role service_role;
select rush.job_enqueue('mail.contact', '{"name":"n"}'::jsonb, now() - interval '1 minute', 'jm-exhaust', 2);
create temporary table jm_e1 as select * from rush.job_claim(array['mail.contact'], 1, 60);
select rush.job_fail((select id from jm_e1), 'NETWORK: first', interval '0 seconds', (select lease_token from jm_e1));
create temporary table jm_e2 as select * from rush.job_claim(array['mail.contact'], 1, 60);
select extensions.is((select attempts from jm_e2), 2, 'the second attempt is the last');
set local role postgres;
update rush.job set lease_until = now() - interval '1 second' where idempotency_key = 'jm-exhaust';
select pg_temp.as_service();
set local role service_role;
select count(*) from rush.job_claim(array['mail.contact'], 1, 60);
select extensions.is(
  (select status::text from rush.job where idempotency_key = 'jm-exhaust'), 'DEAD',
  'a job whose lease expires on its final attempt is DEAD, not reclaimed forever'
);
select rush.job_enqueue('mail.contact', '{"name":"n"}'::jsonb, now() - interval '1 minute', 'jm-permanent', 8);
create temporary table jm_p as select * from rush.job_claim(array['mail.contact'], 1, 60);
select extensions.is(
  rush.job_dead((select id from jm_p), 'HTTP_422: rejected for jm@example.invalid', (select lease_token from jm_p)), true,
  'a permanent failure goes straight to DEAD'
);
select extensions.is(
  rush.job_dead((select id from jm_p), 'again', (select lease_token from jm_p)), false,
  'a job that is no longer running cannot be killed twice'
);
set local role postgres;

-- Ledger mirror of DEAD, then a retry through the old name -----------------------------------
insert into rush.notification_outbox(id, cycle_id, application_id, recipient, template_key, template_version, idempotency_key)
values ('ef-ledger-dead', 'ef000000-0000-4000-8000-000000000011', 'ef000000-0000-4000-8000-000000000031', 'ledger@umich.edu',
        'APPLICATION_RECEIVED', 2, 'application-received:ef-ledger-dead');
update rush.job set max_attempts = 1, run_at = now() - interval '1 minute' where idempotency_key = 'application-received:ef-ledger-dead';
select pg_temp.as_service();
set local role service_role;
create temporary table jm_d as select * from rush.job_claim(array['mail.application_receipt'], 1, 60);
select extensions.is(
  rush.job_fail((select id from jm_d), 'HTTP_500: boom', interval '1 minute', (select lease_token from jm_d)),
  'DEAD'::rush.job_status, 'the last failed attempt is DEAD'
);
set local role postgres;
select extensions.is(
  (select status || '/' || last_error_category from rush.notification_outbox where id = 'ef-ledger-dead'),
  'FAILED/HTTP_500', 'DEAD shows on the ledger as FAILED with its category'
);

select pg_temp.as_user('ef000000-0000-4000-8000-000000000002');
set local role authenticated;
select rush.retry_notification('ef-ledger-dead');
set local role postgres;
select extensions.is(
  (select j.status::text || '/' || o.status || '/' || (j.max_attempts - j.attempts) from rush.job j, rush.notification_outbox o
   where j.idempotency_key = 'application-received:ef-ledger-dead' and o.id = 'ef-ledger-dead'),
  'QUEUED/PENDING/3', 'retry_notification requeues the same job with three more attempts and the ledger follows'
);
select pg_temp.as_user('ef000000-0000-4000-8000-000000000003');
set local role authenticated;
select extensions.throws_ok($$select rush.retry_notification('ef-ledger-dead')$$, '42501', 'board role required', 'a Member cannot retry a notification');
set local role postgres;

-- job.retry command and who may use it ---------------------------------------------------------
insert into rush.job (id, kind, payload, status, attempts, max_attempts, finished_at, last_error, idempotency_key) values
  ('ef300000-0000-4000-8000-000000000001', 'mail.board_message', '{"cycle_id":"ef000000-0000-4000-8000-000000000011","application_id":"a"}', 'DEAD', 8, 8, now(),
   'HTTP_422: rejected for secret.person@example.invalid   and more', 'jm-dead-cycle'),
  ('ef300000-0000-4000-8000-000000000002', 'mail.contact', '{"name":"x"}', 'DEAD', 8, 8, now(), 'HTTP_500: boom', 'jm-dead-nocycle'),
  ('ef300000-0000-4000-8000-000000000003', 'mail.board_message', '{"cycle_id":"ef000000-0000-4000-8000-000000000012"}', 'DEAD', 8, 8, now(), 'HTTP_500: other cycle', 'jm-dead-other-cycle');

select pg_temp.as_user('ef000000-0000-4000-8000-000000000003');
set local role authenticated;
select extensions.throws_ok($$select rush.cmd_job_retry('ef400000-0000-4000-8000-000000000001', 'ef300000-0000-4000-8000-000000000001')$$,
  '42501', 'forbidden', 'a Member cannot retry a job');
select extensions.throws_ok($$select * from rush.job_dead_list()$$, '42501', 'board access required', 'a Member cannot list failed jobs');
set local role postgres;

select pg_temp.as_user('ef000000-0000-4000-8000-000000000002');
set local role authenticated;
select extensions.is(
  (select array_agg(id::text order by id) from rush.job_dead_list() where id::text like 'ef300000-%'),
  array['ef300000-0000-4000-8000-000000000001'],
  'a Board member lists only failed jobs of cycles they manage; cycle-less jobs are Owner-only'
);
select extensions.is(
  (select error_summary from rush.job_dead_list() where id = 'ef300000-0000-4000-8000-000000000001'),
  'HTTP_422: rejected for [email] and more', 'the error summary hides addresses and collapses whitespace'
);
select extensions.ok(
  (select not ('payload' = any (p.proargnames)) and not ('last_error' = any (p.proargnames)) from pg_proc p where p.proname = 'job_dead_list' and p.pronamespace = 'rush'::regnamespace),
  'the failed-job list never returns payloads or raw errors'
);
select extensions.throws_ok($$select rush.cmd_job_retry('ef400000-0000-4000-8000-000000000002', 'ef300000-0000-4000-8000-000000000002')$$,
  '42501', 'forbidden', 'a Board member cannot retry a job that belongs to no cycle');
select extensions.throws_ok($$select rush.cmd_job_retry('ef400000-0000-4000-8000-000000000003', 'ef300000-0000-4000-8000-000000000003')$$,
  '42501', 'forbidden', 'a Board member cannot retry another cycle''s job');
select extensions.throws_ok($$select rush.cmd_job_retry('ef400000-0000-4000-8000-000000000004', 'ef300000-0000-4000-8000-0000000000ff')$$,
  '42501', 'forbidden', 'a missing job looks the same as a forbidden one');
insert into jm_results values ('retry', rush.cmd_job_retry('ef400000-0000-4000-8000-000000000001', 'ef300000-0000-4000-8000-000000000001'));
select extensions.is((select value->>'status' from jm_results where key = 'retry'), 'QUEUED', 'a Board member retries a job of their cycle');
select extensions.is(
  rush.cmd_job_retry('ef400000-0000-4000-8000-000000000001', 'ef300000-0000-4000-8000-000000000001'),
  (select value from jm_results where key = 'retry'), 'replaying the retry command returns the stored result'
);
select extensions.throws_ok($$select rush.cmd_job_retry('ef400000-0000-4000-8000-000000000005', 'ef300000-0000-4000-8000-000000000001')$$,
  'P0001', 'Only failed jobs can be retried.', 'a job that is not DEAD cannot be retried again');
set local role postgres;
select extensions.is(
  (select status::text || '/' || (max_attempts - attempts) from rush.job where id = 'ef300000-0000-4000-8000-000000000001'),
  'QUEUED/3', 'the retried job is queued with three more attempts'
);
select extensions.is(
  (select count(*)::int from rush.event_log where command = 'job.retry' and event_type = 'job.retried'
     and aggregate_id = 'ef300000-0000-4000-8000-000000000001' and actor_id = 'ef000000-0000-4000-8000-000000000002'
     and cycle_id = 'ef000000-0000-4000-8000-000000000011'),
  1, 'the retry is audited once in the event log with its actor and cycle'
);

select pg_temp.as_user('ef000000-0000-4000-8000-000000000001');
set local role authenticated;
select extensions.is(
  (select array_agg(id::text order by id) from rush.job_dead_list() where id::text like 'ef300000-%'),
  array['ef300000-0000-4000-8000-000000000002'],
  'an Owner lists cycle-less jobs and the jobs of cycles they manage, not other cycles'
);
select extensions.is(
  (rush.cmd_job_retry('ef400000-0000-4000-8000-000000000006', 'ef300000-0000-4000-8000-000000000002')->>'status'), 'QUEUED',
  'an Owner retries a job that belongs to no cycle'
);
set local role postgres;

-- Drain heartbeat and health ------------------------------------------------------------------
select pg_temp.as_service();
set local role service_role;
select extensions.is((select last_success_at is null and last_drain_at is null from rush.job_health()), true, 'before any drain there is no heartbeat');
select rush.job_drain_record(now() - interval '2 seconds');
select extensions.is(
  (select last_success_at is not null and last_drain_error is null from rush.job_health()), true,
  'an idle drain still records a heartbeat'
);
select extensions.ok((select last_success_age < interval '1 minute' from rush.job_health()), 'health reports how long ago the last drain finished');
set local role postgres;
select extensions.is((select count(*)::int from rush.job_drain_run), 0, 'an idle drain does not add a history row');
select pg_temp.as_service();
set local role service_role;
select rush.job_drain_record(now() - interval '2 seconds', 3, 2, 1, 0, 0);
select rush.job_drain_record(now() - interval '2 seconds', 0, 0, 0, 0, 0, 'db down');
set local role postgres;
select extensions.is((select count(*)::int from rush.job_drain_run), 2, 'a drain that did work, and one that failed, are kept');
select pg_temp.as_service();
set local role service_role;
select extensions.is(
  (select last_drain_error from rush.job_health()), 'db down', 'health shows the last drain error until a drain succeeds');
select rush.job_drain_record(now());
select extensions.is((select last_drain_error from rush.job_health()), null, 'a successful drain clears the error');
set local role postgres;

-- Finished work is pruned by the drain once a day.
insert into rush.job (kind, status, finished_at, idempotency_key, attempts) values ('echo', 'DONE', now() - interval '31 days', 'jm-old-done', 1), ('echo', 'DONE', now() - interval '1 day', 'jm-new-done', 1);
update rush.job_drain_state set last_pruned_at = now() - interval '2 days';
select pg_temp.as_service();
set local role service_role;
select rush.job_drain_record(now());
set local role postgres;
select extensions.is(
  (select array_agg(idempotency_key order by idempotency_key) from rush.job where idempotency_key in ('jm-old-done', 'jm-new-done')),
  array['jm-new-done'], 'DONE jobs older than 30 days are pruned and recent ones kept'
);

-- Board message as one command -------------------------------------------------------------------
select pg_temp.as_user('ef000000-0000-4000-8000-000000000002');
set local role authenticated;
insert into jm_results values ('bulk', rush.cmd_send_board_message('ef500000-0000-4000-8000-000000000001', 'ef000000-0000-4000-8000-000000000011', array['SUBMITTED'], '  Next steps ', 'Hello there'));
select extensions.is((select (value->>'queued')::int from jm_results where key = 'bulk'), 2, 'every applicant in the chosen statuses gets a job');
select extensions.is(
  rush.cmd_send_board_message('ef500000-0000-4000-8000-000000000001', 'ef000000-0000-4000-8000-000000000011', array['SUBMITTED'], '  Next steps ', 'Hello there'),
  (select value from jm_results where key = 'bulk'), 'a replay returns the stored result');
select extensions.throws_ok($$select rush.cmd_send_board_message('ef500000-0000-4000-8000-000000000002', 'ef000000-0000-4000-8000-000000000012', array['SUBMITTED'], 's', 'b')$$,
  '42501', 'forbidden', 'a Board member of another cycle cannot message this one');
select extensions.throws_ok($$select rush.cmd_send_board_message('ef500000-0000-4000-8000-000000000003', 'ef000000-0000-4000-8000-000000000011', array[]::text[], 's', 'b')$$,
  '22023', 'pick at least one pipeline status', 'a message needs a segment');
select extensions.throws_ok($$select rush.cmd_send_board_message('ef500000-0000-4000-8000-000000000004', 'ef000000-0000-4000-8000-000000000011', array['SUBMITTED'], '', 'b')$$,
  '22023', null, 'a message needs a subject');
set local role postgres;
select extensions.is(
  (select count(*)::int from rush.job where kind = 'mail.board_message' and idempotency_key like 'board-message:ef500000-0000-4000-8000-000000000001:%'),
  2, 'the replay queued nothing new'
);
select extensions.is(
  (select count(distinct payload->>'subject') || '/' || count(*) from rush.job where idempotency_key like 'board-message:ef500000-0000-4000-8000-000000000001:%'),
  '1/2', 'the subject is trimmed once and shared');
select extensions.is(
  (select count(*)::int from rush.event_log where command = 'board.message.send' and event_type = 'board_message.queued' and data->>'recipients' = '2'),
  1, 'the queueing is audited once without message text');
select extensions.is(
  (select count(*)::int from rush.event_log where data::text like '%Hello there%'), 0, 'message text never enters the event log');

select pg_temp.as_service();
set local role service_role;
select rush.message_record_sent('ef300000-0000-4000-8000-000000000001', 'ef000000-0000-4000-8000-000000000031', 'BULK', 'ledger@umich.edu', 'Next steps');
select rush.message_record_sent('ef300000-0000-4000-8000-000000000001', 'ef000000-0000-4000-8000-000000000031', 'BULK', 'ledger@umich.edu', 'Next steps');
set local role postgres;
select extensions.is((select count(*)::int from rush.messages where source_job_id = 'ef300000-0000-4000-8000-000000000001'), 1,
  'a re-run of the same job writes one history row');

-- Reminders: schedule from the obligation, then claim at delivery ---------------------------------------------------------
update rush.rush_cycles set closes_at = now() + interval '7 days' where id = 'ef000000-0000-4000-8000-000000000011';
insert into auth.users(id, email, raw_user_meta_data) values ('ef000000-0000-4000-8000-000000000006', 'jm-draft@example.invalid', '{"display_name":"Draft Person"}'::jsonb);
insert into rush.pnms(id, name, contact, normalized_contact, uniqname, auth_user_id) values
  ('ef000000-0000-4000-8000-000000000022', 'Draft Person', 'jm-draft@example.invalid', 'jm-draft@example.invalid', 'jmdraft', 'ef000000-0000-4000-8000-000000000006');
insert into rush.applications(id, pnm_id, cycle_id, status) values
  ('ef000000-0000-4000-8000-000000000032', 'ef000000-0000-4000-8000-000000000022', 'ef000000-0000-4000-8000-000000000011', 'DRAFT');
select extensions.is(
  (select run_at from rush.job where payload->>'subject_id' = 'ef000000-0000-4000-8000-000000000032'),
  now() + interval '5 days', 'creating a draft schedules its job 48 hours before the deadline'
);
select extensions.ok(
  exists (select 1 from rush.job where payload->>'subject_id' = 'ef000000-0000-4000-8000-000000000032'
    and not (payload ?| array['email', 'name', 'detail', 'due_at']) and attempts = 0)
  and not exists (select 1 from rush.reminders_sent where subject_id = 'ef000000-0000-4000-8000-000000000032'),
  'a future job stores identifiers and leaves the delivery claim available'
);
-- The migrated schema only allows one open cycle and requires a nonblank profile name.
-- Vary the open cycle deadline directly and exercise the eligibility rules permitted by that schema.
insert into auth.users(id, email, raw_user_meta_data) values
  ('ef000000-0000-4000-8000-000000000007', 'jm-reminded@example.invalid', '{"display_name":"Already reminded"}'),
  ('ef000000-0000-4000-8000-000000000008', 'jm-no-email@example.invalid', '{"display_name":"No email"}'),
  ('ef000000-0000-4000-8000-000000000009', 'jm-closed@example.invalid', '{"display_name":"Closed cycle"}');
update rush.profiles set primary_email = null where id = 'ef000000-0000-4000-8000-000000000008';
insert into rush.pnms(id, name, contact, normalized_contact, uniqname, auth_user_id) values
  ('jm-already-reminded', 'Reminded', 'jm-reminded@example.invalid', 'jm-reminded@example.invalid', 'jmreminded', 'ef000000-0000-4000-8000-000000000007'),
  ('jm-no-email', 'No email', 'jm-no-email@example.invalid', 'jm-no-email@example.invalid', 'jmnoemail', 'ef000000-0000-4000-8000-000000000008'),
  ('jm-closed-cycle', 'Closed', 'jm-closed@example.invalid', 'jm-closed@example.invalid', 'jmclosed', 'ef000000-0000-4000-8000-000000000009'),
  ('jm-no-account', 'No account', 'jm-no-account@example.invalid', 'jm-no-account@example.invalid', 'jmnoaccount', null);
insert into rush.applications(id, pnm_id, cycle_id, status) values
  ('jm-already-reminded', 'jm-already-reminded', 'ef000000-0000-4000-8000-000000000011', 'DRAFT'),
  ('jm-no-email', 'jm-no-email', 'ef000000-0000-4000-8000-000000000011', 'DRAFT'),
  ('jm-closed-cycle', 'jm-closed-cycle', 'ef000000-0000-4000-8000-000000000012', 'DRAFT'),
  ('jm-no-account', 'jm-no-account', 'ef000000-0000-4000-8000-000000000011', 'DRAFT');
insert into rush.reminders_sent(kind, subject_id, recipient_id)
values ('APPLICATION_DRAFT', 'jm-already-reminded', 'ef000000-0000-4000-8000-000000000007');
update rush.rush_cycles set closes_at = now() + interval '1 day' where id = 'ef000000-0000-4000-8000-000000000012';

select pg_temp.as_user('ef000000-0000-4000-8000-000000000002');
set local role authenticated;
select extensions.throws_ok($$select rush.pending_reminders()$$, '42501', null,
  'even Board cannot read reminder recipients directly');
set local role postgres;
update rush.rush_cycles set closes_at = now() + interval '7 days' where id = 'ef000000-0000-4000-8000-000000000011';
select pg_temp.as_service();
set local role service_role;
select extensions.is(rush.pending_reminders(), '[]'::jsonb, 'a deadline a week away is outside the reminder window');
set local role postgres;
update rush.rush_cycles set closes_at = now() + interval '1 day' where id = 'ef000000-0000-4000-8000-000000000011';
set local role service_role;
select extensions.is(
  rush.pending_reminders(),
  jsonb_build_array(jsonb_build_object('kind', 'APPLICATION_DRAFT',
    'subjectId', 'ef000000-0000-4000-8000-000000000032', 'recipientId', 'ef000000-0000-4000-8000-000000000006',
    'name', 'Draft Person', 'email', 'jm-draft@example.invalid', 'detail', 'Jobs open cycle',
    'dueAt', now() + interval '1 day')),
  'only an eligible unsent draft yields a reminder with its real deadline and cycle name'
);
set local role postgres;
select extensions.is(
  (select run_at from rush.job where payload->>'subject_id' = 'ef000000-0000-4000-8000-000000000032'),
  now() - interval '1 day', 'advancing a deadline reschedules an unclaimed job'
);
-- Model stale rows already in the queue ahead of the valid draft.
create temporary table jm_submitted_app as
select a.id from rush.applications a join rush.pnms p on p.id = a.pnm_id
where a.cycle_id = 'ef000000-0000-4000-8000-000000000011'
  and p.auth_user_id = 'ef000000-0000-4000-8000-000000000004';
update rush.job set run_at = now() - interval '2 days'
where kind = 'mail.reminder' and payload->>'subject_id' in ('jm-already-reminded', (select id from jm_submitted_app));
update rush.profiles set primary_email = 'jm-renamed@example.invalid' where id = 'ef000000-0000-4000-8000-000000000006';
set local role service_role;
select extensions.is(rush.enqueue_reminders(), 3, 'the compatibility RPC counts ready jobs, including candidates awaiting revalidation');
create temporary table jm_reminder_lease as select * from rush.job_claim(array['mail.reminder'], 1, 60);
select extensions.is(
  (select (payload->>'email') || '|' || (payload->>'detail') from jm_reminder_lease),
  'jm-renamed@example.invalid|Jobs open cycle',
  'the lease moves past obsolete jobs and materializes the current address for the existing worker'
);
select extensions.is(rush.enqueue_reminders(), 0, 'the lease and revalidation dispose of all ready jobs');
select rush.job_fail((select id from jm_reminder_lease), 'NETWORK: retry', interval '0 seconds', (select lease_token from jm_reminder_lease));
set local role postgres;
update rush.profiles set primary_email = 'jm-second-rename@example.invalid' where id = 'ef000000-0000-4000-8000-000000000006';
set local role service_role;
select extensions.ok(
  (select j.id = original.id and j.payload = original.payload and j.attempts = 2
    from rush.job_claim(array['mail.reminder'], 1, 60) j cross join jm_reminder_lease original),
  'retry preserves the job ID and the original provider payload'
);
set local role postgres;
select extensions.ok(
  exists (select 1 from rush.job where payload->>'subject_id' = (select id from jm_submitted_app) and status = 'DONE' and attempts = 0)
  and not exists (select 1 from rush.reminders_sent where subject_id = (select id from jm_submitted_app)),
  'a submitted application closes the queued reminder without a send attempt or delivery claim'
);
select extensions.ok(
  exists (select 1 from rush.job where payload->>'subject_id' = 'jm-already-reminded'
    and status = 'QUEUED' and attempts = 0 and run_at = now() + interval '15 minutes'),
  'a legacy worker holding the delivery claim defers the job without a send attempt'
);

select extensions.is(
  (select kind || '/' || (payload->>'kind') from rush.job where idempotency_key like 'reminder:APPLICATION_DRAFT:ef000000-0000-4000-8000-000000000032:%'),
  'mail.reminder/APPLICATION_DRAFT', 'the reminder is one mail job');
select extensions.is(
  (select count(*)::int from rush.reminders_sent where subject_id = 'ef000000-0000-4000-8000-000000000032'), 1,
  'the claim row exists exactly once');

set local role service_role;
select rush.release_reminder('APPLICATION_DRAFT', 'jm-already-reminded', 'ef000000-0000-4000-8000-000000000007');
set local role postgres;
update rush.job set run_at = now() where payload->>'subject_id' = 'jm-already-reminded';
set local role service_role;
select extensions.is(
  (select payload->>'email' from rush.job_claim(array['mail.reminder'], 1, 60)),
  'jm-reminded@example.invalid', 'a legacy worker releasing the ledger lets the next scheduled claim deliver'
);
set local role postgres;

-- Evaluation reminders use the round, even after the draft nudge has been claimed.
insert into rush.rounds(id, cycle_id, kind, name, status, weight, closes_at)
values ('jm-reminder-round', 'ef000000-0000-4000-8000-000000000011', 'SPEED_DATING', 'Speed Dating',
  'ACTIVE', 20, now() + interval '1 day');
insert into rush.evaluation_assignments(round_id, application_id, evaluator_id, status)
values
  ('jm-reminder-round', 'ef000000-0000-4000-8000-000000000031', 'ef000000-0000-4000-8000-000000000003', 'ASSIGNED'),
  ('jm-reminder-round', 'ef000000-0000-4000-8000-000000000032', 'ef000000-0000-4000-8000-000000000003', 'IN_PROGRESS');
select extensions.is(
  (select count(*) from rush.job where payload->>'subject_id' = 'jm-reminder-round'),
  1::bigint, 'multiple assignments in a round schedule one reminder per reviewer'
);
set local role service_role;
select extensions.is(
  rush.pending_reminders(),
  jsonb_build_array(jsonb_build_object('kind', 'EVALUATION_DUE', 'subjectId', 'jm-reminder-round',
    'recipientId', 'ef000000-0000-4000-8000-000000000003', 'name', 'Jobs member',
    'email', 'jm-member@example.invalid', 'detail', 'Speed Dating', 'dueAt', now() + interval '1 day')),
  'an evaluator with assigned work in a closing round is owed a reminder'
);
set local role postgres;
update rush.rounds set closes_at = now() + interval '7 days' where id = 'jm-reminder-round';
update rush.job set run_at = now() where payload->>'subject_id' = 'jm-reminder-round';
set local role service_role;
select extensions.is((select count(*) from rush.job_claim(array['mail.reminder'], 1, 60)), 0::bigint,
  'an early claim after a deadline moves does not yield a reminder');
set local role postgres;
select extensions.ok(
  exists (select 1 from rush.job where payload->>'subject_id' = 'jm-reminder-round'
    and status = 'QUEUED' and attempts = 0 and run_at = now() + interval '5 days'),
  'lease-time revalidation restores the later job time while leaving all attempts available'
);
delete from rush.evaluation_assignments where round_id = 'jm-reminder-round';
update rush.job set run_at = now() where payload->>'subject_id' = 'jm-reminder-round';
set local role service_role;
select extensions.is((select count(*) from rush.job_claim(array['mail.reminder'], 1, 60)), 0::bigint,
  'no evaluation reminder goes out when the reviewer has no assignments left in the round');
set local role postgres;

-- Drain schedule: inert unless configured -------------------------------------------------------------------
select extensions.ok(
  exists (select 1 from cron.job where jobname = 'rush-job-drain' and schedule = '* * * * *' and command = 'select rush.job_drain_ping()'),
  'a per-minute drain schedule exists'
);
create temporary table jm_net_before as select count(*) as n from net.http_request_queue;
select extensions.is(rush.job_drain_ping(), 'unconfigured', 'without secrets the ping does nothing');
select extensions.is((select count(*) from net.http_request_queue), (select n from jm_net_before), 'and queues no HTTP request');
select vault.create_secret('https://example.invalid/api/jobs/drain', 'job_drain_url');
select extensions.is(rush.job_drain_ping(), 'unconfigured', 'a URL alone is still inert');
select vault.create_secret('synthetic-cron-secret', 'job_drain_secret');
select extensions.is(rush.job_drain_ping(), 'sent', 'with both secrets the ping posts');
select extensions.is((select count(*) from net.http_request_queue), (select n from jm_net_before) + 1, 'exactly one request is queued');
select extensions.is(
  (select headers->>'Authorization' from net.http_request_queue order by id desc limit 1), 'Bearer synthetic-cron-secret',
  'the request carries the cron secret as a bearer token');
select vault.update_secret((select id from vault.secrets where name = 'job_drain_url'), 'http://example.invalid/api/jobs/drain');
select extensions.is(rush.job_drain_ping(), 'invalid_url', 'a non-https URL outside localhost is refused');
select vault.update_secret((select id from vault.secrets where name = 'job_drain_url'), 'http://host.docker.internal:3000/api/jobs/drain');
select extensions.is(rush.job_drain_ping(), 'sent', 'a local development URL is accepted');
select vault.update_secret((select id from vault.secrets where name = 'job_drain_secret'), '');
select extensions.is(rush.job_drain_ping(), 'unconfigured', 'blanking the secret turns it off again');

select extensions.finish();
rollback;
