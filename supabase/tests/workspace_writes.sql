-- Synthetic identities on the migrated schema. Never contacts a mail service.
begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(36);

insert into auth.users(id,email,raw_user_meta_data)
  select ('83000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
    'workspace-' || n || '@example.invalid', jsonb_build_object('display_name','Workspace fixture ' || n)
  from generate_series(1,5) n;
insert into rush.auth_identities(issuer,subject,app_user_id)
  select 'https://workspace.example.invalid',id::text,id from rush.profiles where id::text like '83000000-%';
update rush.rush_cycles set status='CLOSED' where status in ('DRAFT','OPEN','IN_PROCESS','DECISION_LOCK');
insert into rush.rush_cycles(id,name,status) values
  ('ws-cycle','Workspace sample','OPEN'),('ws-other','Past workspace sample','CLOSED');
insert into rush.memberships(user_id,cycle_id,role,active) values
  ('83000000-0000-4000-8000-000000000001','ws-cycle','BOARD',true),
  ('83000000-0000-4000-8000-000000000002','ws-cycle','RECRUITMENT_COMMITTEE',true),
  ('83000000-0000-4000-8000-000000000003','ws-cycle','MEMBER',true),
  ('83000000-0000-4000-8000-000000000004','ws-other','OWNER',true),
  ('83000000-0000-4000-8000-000000000005','ws-cycle','OWNER',true);
insert into rush.pnms(id,name,contact,normalized_contact,uniqname)
  select 'ws-person-' || n, 'Fictional applicant ' || n, 'sample' || n || '@example.invalid',
    'sample' || n || '@example.invalid', 'sample' || n from generate_series(1,4) n;
insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at) values
  ('ws-app','ws-person-1','ws-cycle','SUBMITTED',now()),
  ('ws-uncertain','ws-person-2','ws-cycle','SUBMITTED',now()),
  ('ws-draft','ws-person-3','ws-cycle','DRAFT',null),
  ('ws-outside','ws-person-4','ws-other','SUBMITTED',now());
insert into rush.notification_outbox
  (id, cycle_id, application_id, recipient, template_key, idempotency_key, status, attempt_count, uncertain_since)
values
  ('ws-retry','ws-cycle','ws-app','sample1@example.invalid','APPLICATION_RECEIVED','ws-retry-key','FAILED',1,null),
  ('ws-hold','ws-cycle','ws-uncertain','sample2@example.invalid','APPLICATION_RECEIVED','ws-hold-key','FAILED',2,now()),
  ('ws-other-mail','ws-other','ws-outside','sample4@example.invalid','APPLICATION_RECEIVED','ws-other-key','FAILED',1,null);

-- No browser credential can skip what the operator reviewed or act as the worker.
select extensions.ok(not exists(
  select 1 from unnest(array[
    'rush.set_application_status(text,rush.application_status)',
    'rush.set_cycle_application_window(text,timestamptz,timestamptz)',
    'rush.set_application_questions(text,jsonb)',
    'rush.set_cycle_status(text,rush.cycle_status)',
    'rush.set_round_status(text,rush.round_status)'
  ]) as writer(signature)
  where has_function_privilege('authenticated',signature,'execute')
     or has_function_privilege('anon',signature,'execute')
), 'unreviewed writers are private');
select extensions.ok(not exists(
  select 1 from unnest(array[
    'rush.begin_notification_run()', 'rush.finish_notification_run(uuid,boolean)',
    'rush.claim_notification_attempt(text)', 'rush.claim_notification(text)',
    'rush.complete_notification(text,boolean,text,text,boolean,integer)'
  ]) as worker(signature)
  where has_function_privilege('authenticated',signature,'execute')
    or has_function_privilege('anon',signature,'execute')
    or not has_function_privilege('service_role',signature,'execute')
), 'only the worker can claim and complete notifications');

set local role authenticated;
set local "request.jwt.claims" = '{"iss":"https://workspace.example.invalid","sub":"83000000-0000-4000-8000-000000000003","role":"authenticated"}';
select extensions.throws_ok($$select rush.save_cycle_settings('ws-cycle','fake','{"action":"SET_CYCLE_STATUS","status":"IN_PROCESS"}')$$,
  '42501','forbidden','membership alone does not confer write access');
select extensions.throws_ok($$select rush.claim_message_send('ws-cycle','83000000-0000-4000-8000-000000000099',1)$$,
  '42501','Recruitment access required','members cannot reserve a send');
select extensions.throws_ok($$select rush.move_application_stage('ws-cycle','ws-app','SUBMITTED','ELIGIBLE')$$,
  '42501','Recruitment access required','members cannot move applicants');

set local "request.jwt.claims" = '{"iss":"https://workspace.example.invalid","sub":"83000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.throws_ok($$select rush.move_application_stage('ws-cycle','ws-outside','SUBMITTED','ELIGIBLE')$$,
  'P0002','Application missing','a file in a different cycle cannot be moved');
select extensions.throws_ok($$select rush.move_application_stage('ws-cycle','ws-draft','DRAFT','SUBMITTED')$$,
  '22023','Invalid manual stage change','a stage change cannot submit an applicant draft');
select extensions.is(rush.move_application_stage('ws-cycle','ws-app','SUBMITTED','NEEDS_INFO')->>'status',
  'NEEDS_INFO','committee receives a scoped move receipt');
select extensions.throws_ok($$select rush.move_application_stage('ws-cycle','ws-app','SUBMITTED','ELIGIBLE')$$,
  '55000','Application stage changed','a second tab cannot replace the first move');
select extensions.ok(rush.claim_message_send('ws-cycle','83000000-0000-4000-8000-000000000099',1),
  'committee can reserve one reviewed batch');
select extensions.ok(not rush.claim_message_send('ws-cycle','83000000-0000-4000-8000-000000000099',1),
  'a repeated request cannot acquire the reservation again');
select extensions.throws_ok($$select rush.record_message_batch('ws-cycle','83000000-0000-4000-8000-000000000099',0,'Test',
  '[{"id":"ws-outside","recipient":"sample4@example.invalid","accepted":true}]')$$,
  '22023','Invalid outcome','a cross-cycle outcome cannot enter the log');
select extensions.is(rush.record_message_batch('ws-cycle','83000000-0000-4000-8000-000000000099',0,'Synthetic message',
  '[{"id":"ws-app","recipient":"sample1@example.invalid","accepted":true}]'),
  '{"cycleId":"ws-cycle","total":1,"recorded":1,"accepted":1}'::jsonb,'a recorded batch returns only aggregate progress');
select extensions.is((select count(*)::int from rush.mutation_receipts where operation='BULK_MESSAGE'),
  1,'the sender can check their own receipt');
select extensions.throws_ok($$select rush.notification_delivery_summary('ws-cycle')$$,
  '42501','Board role required','committee cannot see delivery health');
select extensions.throws_ok($$select rush.retry_notification('ws-retry',1)$$,
  '42501','Board role required','committee cannot request retries');

set local "request.jwt.claims" = '{"iss":"https://workspace.example.invalid","sub":"83000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.is((select count(*)::int from rush.mutation_receipts where operation='BULK_MESSAGE'),
  0,'another Board operator cannot claim the sender receipt as their own');
select extensions.is((select count(*)::int from rush.messages where application_id='ws-app' and kind='BULK'),
  1,'the cycle log contains the single confirmed batch');
select extensions.is((rush.notification_delivery_summary('ws-cycle')->>'failed')::int,
  2,'the selected cycle excludes the failure in the other cycle');
select extensions.is((rush.notification_delivery_summary('ws-cycle')->>'held')::int,
  1,'held deliveries are distinguished from safe retries');
select extensions.throws_ok($$select rush.retry_notification('ws-hold',2)$$,
  '55000','Check the provider record before any new send.','an ambiguous attempt cannot be replayed');
select extensions.throws_ok($$select rush.retry_notification('ws-retry',0)$$,
  '55000','This email changed. Refresh to check its current status.','a stale attempt number is rejected');
select extensions.lives_ok($$select rush.retry_notification('ws-retry',1)$$,'a definite failure can be requeued once');
select extensions.throws_ok($$select rush.retry_notification('ws-retry',1)$$,
  '55000','This email changed. Refresh to check its current status.','an old retry request cannot queue twice');
select extensions.throws_ok($$select rush.cycle_settings_snapshot('ws-other')$$,
  '42501','forbidden','settings stay in the authorized cycle');
do $$ begin
  perform set_config('workspace.revision',rush.cycle_settings_snapshot('ws-cycle')->>'windowRevision',true);
end; $$;
select extensions.is(rush.save_cycle_settings('ws-cycle',current_setting('workspace.revision'),
  '{"action":"SET_CYCLE_WINDOW","opensAt":"2027-01-03T13:00:00Z","closesAt":"2027-01-15T21:00:00Z"}')->>'previousRevision',
  current_setting('workspace.revision'),'the settings receipt identifies the reviewed version');
select extensions.throws_ok($$select rush.save_cycle_settings('ws-cycle',current_setting('workspace.revision'),
  '{"action":"SET_CYCLE_WINDOW","opensAt":"2027-01-03T13:00:00Z","closesAt":"2027-01-16T21:00:00Z"}')$$,
  '55000','cycle settings changed','a stale settings form cannot overwrite the current window');

select extensions.throws_ok($$select rush.set_membership_role('83000000-0000-4000-8000-000000000003','ws-cycle','BOARD')$$,
  '42501','owner required','Board alone cannot grant Board access');
set local role service_role;
set local "request.jwt.claims" = '{"role":"service_role"}';
select extensions.is(rush.claim_notification_attempt('ws-retry')->>'attemptCount','2','the service resumes the expected attempt');
select extensions.throws_ok($$select rush.complete_notification('ws-retry',true,'synthetic-old',null,false,1)$$,
  '55000','notification claim changed','a late worker cannot complete the new attempt');
select extensions.is(rush.complete_notification('ws-retry',true,'synthetic-accepted',null,false,2),
  'SENT','the matching worker can record a synthetic acceptance');

set local role authenticated;
set local "request.jwt.claims" = '{"iss":"https://workspace.example.invalid","sub":"83000000-0000-4000-8000-000000000004","role":"authenticated"}';
select extensions.throws_ok($$select rush.notification_delivery_summary('ws-cycle')$$,
  '42501','Board role required','an owner of another cycle cannot see these deliveries');
select extensions.throws_ok($$select rush.move_application_stage('ws-cycle','ws-app','NEEDS_INFO','ELIGIBLE')$$,
  '42501','Recruitment access required','an owner of another cycle cannot update this roster');

-- Verify membership changes with synthetic role claims, including removal.
set local "request.jwt.claims" = '{"iss":"https://workspace.example.invalid","sub":"83000000-0000-4000-8000-000000000005","role":"authenticated"}';
select extensions.throws_ok($$select rush.set_membership_role('83000000-0000-4000-8000-000000000005','ws-cycle','BOARD')$$,
  '42501','self role change forbidden','owners cannot change their own role');
do $$ begin
  perform rush.set_membership_role('83000000-0000-4000-8000-000000000003','ws-cycle','BOARD');
end; $$;
select extensions.ok(exists (select 1 from rush.memberships where user_id='83000000-0000-4000-8000-000000000003'
  and cycle_id='ws-cycle' and role='BOARD' and active),'the owner can grant Board access');
do $$ begin
  perform rush.set_membership_role('83000000-0000-4000-8000-000000000003','ws-cycle','MEMBER');
end; $$;
select extensions.ok(exists (select 1 from rush.memberships where user_id='83000000-0000-4000-8000-000000000003'
  and cycle_id='ws-cycle' and role='MEMBER' and active)
  and not exists (select 1 from rush.memberships where user_id='83000000-0000-4000-8000-000000000003'
  and cycle_id='ws-cycle' and role='BOARD' and active),
  'demotion removes Board access');
select * from extensions.finish();
rollback;
