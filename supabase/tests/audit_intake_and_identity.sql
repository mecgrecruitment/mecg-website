-- Applicant contact, walk-up check-in, staff-added applicants, redaction,
-- identity sync and the message log. All rows are synthetic.
begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(17);

-- 01 owner, 02 applicant, 03 walk-up whose uniqname was typed by someone else
insert into auth.users(id, email, raw_user_meta_data) values
  ('a3000000-0000-4000-8000-000000000001', 'in-owner@example.invalid', '{"display_name":"Intake owner"}'),
  ('a3000000-0000-4000-8000-000000000002', 'inapplicant@umich.edu', '{"display_name":"Intake applicant"}'),
  ('a3000000-0000-4000-8000-000000000003', 'inwalkup@umich.edu', '{"display_name":"Intake walkup"}');

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status, created_at) values ('in-cycle', 'Intake cycle', 'OPEN', now() + interval '1 second');
insert into rush.memberships(user_id, cycle_id, role) values ('a3000000-0000-4000-8000-000000000001', 'in-cycle', 'OWNER');

-- The route saves a draft before it submits.
insert into rush.pnms(id, auth_user_id, name, contact, normalized_contact) values
  ('in-p', 'a3000000-0000-4000-8000-000000000002', 'Intake applicant', 'inapplicant@umich.edu', 'inapplicant@umich.edu');
insert into rush.applications(id, pnm_id, cycle_id, status, draft_revision) values
  ('in-a', 'in-p', 'in-cycle', 'DRAFT', 'a3000000-0000-4000-8000-0000000000bb');
insert into storage.objects(bucket_id, name, owner_id) values
  ('resumes', 'a3000000-0000-4000-8000-000000000002/in-cycle/resume.pdf', 'a3000000-0000-4000-8000-000000000002');
insert into rush.application_documents(id, owner_user_id, cycle_id, kind, object_path, original_filename, declared_size, status) values
  (gen_random_uuid(), 'a3000000-0000-4000-8000-000000000002', 'in-cycle', 'RESUME',
   'a3000000-0000-4000-8000-000000000002/in-cycle/resume.pdf', 'resume.pdf', 100, 'READY');
insert into rush.events(id, cycle_id, name, status, starts_at, checkin_opens_at, checkin_closes_at, checkin_token_digest) values
  ('in-e', 'in-cycle', 'Walk-up', 'PUBLISHED', now(), now() - interval '1 hour', now() + interval '1 hour',
   encode(extensions.digest('in-token', 'sha256'), 'hex'));

create function pg_temp.act(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('iss', 'http://127.0.0.1:54321/auth/v1',
    'sub', 'a3000000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true),
    set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-00000000000' || n, true)
$$;
grant execute on function pg_temp.act(int) to authenticated;

-- Contact: the applicant passes another student's address and uniqname.
set local role authenticated;
select pg_temp.act(2);
select extensions.lives_ok($$select rush.submit_application_v2('a3000000-0000-4000-8000-0000000000bb', 'in-cycle', 'Synthetic Applicant', 'inwalkup@umich.edu',
  null, null, 'FIRST_YEAR', 'Economics', null, 'a3000000-0000-4000-8000-000000000002/in-cycle/resume.pdf', '{}'::jsonb, true,
  'inwalkup', 'LSA')$$, 'the application submits');
set local role postgres;
select extensions.is((select normalized_contact from rush.pnms where auth_user_id = 'a3000000-0000-4000-8000-000000000002'),
  'inapplicant@umich.edu', 'the stored contact is the signed-in address');
select extensions.is((select recipient from rush.notification_outbox where cycle_id = 'in-cycle'), 'inapplicant@umich.edu',
  'the receipt goes to the signed-in address');

set local role authenticated;
select pg_temp.act(3);
select extensions.lives_ok($$select rush.check_in('in-token')$$, 'a student whose uniqname is taken can still check in');

-- Message log
select pg_temp.act(2);
set local role postgres;
create temporary table in_app on commit drop as
  select a.id from rush.applications a where a.cycle_id = 'in-cycle' and a.status = 'SUBMITTED';
grant select on in_app to authenticated;
set local role authenticated;
select extensions.throws_ok($$select rush.log_message((select id from in_app), 'DECISION', 'anyone@example.invalid', 'You are in', true)$$,
  '42501', 'forbidden', 'an applicant cannot invent a message');
select extensions.throws_ok($$select rush.log_message((select id from in_app), 'APPLICATION_RECEIVED', 'inapplicant@umich.edu', 'Receipt', true)$$,
  '42501', 'forbidden', 'an applicant cannot mark a receipt accepted');
select extensions.lives_ok($$select rush.log_message((select id from in_app), 'APPLICATION_RECEIVED', 'inapplicant@umich.edu', 'Receipt', false)$$,
  'an applicant can still record their own unconfirmed receipt');

-- Withdrawn applicants
set local role postgres;
update rush.applications set status = 'WITHDRAWN' where id = (select id from in_app);
set local role authenticated;
select extensions.throws_ok($$select rush.check_in('in-token')$$, '55000', 'withdrawn applications cannot check in',
  'a withdrawn applicant cannot self check in');

-- Staff adding an applicant
select pg_temp.act(1);
select rush.add_applicant('in-cycle', 'Wrong Name', 'inapplicant@umich.edu');
set local role postgres;
select extensions.is((select name from rush.pnms where normalized_contact = 'inapplicant@umich.edu'), 'Synthetic Applicant',
  'adding an applicant never renames a signed-in person');
set local role authenticated;
select rush.add_applicant('in-cycle', 'First Spelling', 'in-added@example.invalid');
select rush.add_applicant('in-cycle', 'Second Spelling', 'in-added@example.invalid');
set local role postgres;
select extensions.is((select name from rush.pnms where normalized_contact = 'in-added@example.invalid'), 'Second Spelling',
  'a record nobody owns can still be corrected');
select extensions.is((select count(*) from rush.audit_events where action = 'APPLICATION_ADDED' and metadata ->> 'previousName' = 'First Spelling'),
  1::bigint, 'the old name is kept in the audit log');

-- Redacted packets
insert into rush.rounds(id, cycle_id, kind, name, status, weight) values ('in-r', 'in-cycle', 'APPLICATION', 'Screen', 'DRAFT', 30);
insert into rush.rubrics(id, round_id, version) values ('in-rb', 'in-r', 1);
insert into rush.screening_batches(id, cycle_id, rubric_id, created_by) values ('in-b', 'in-cycle', 'in-rb', 'a3000000-0000-4000-8000-000000000001');
insert into rush.screening_packets(id, batch_id, application_id, candidate_code, content, content_hash)
select 'in-pk', 'in-b', id, 'C-000001', '{"responses":[]}'::jsonb, 'synthetic' from in_app;
set local role authenticated;
select extensions.throws_ok($$select rush.update_screening_packet_content('in-pk', '{}')$$, '22023', 'invalid packet content',
  'a packet without responses is refused');
select extensions.throws_ok($$select rush.update_screening_packet_content('in-pk', '{"responses":[]}')$$, '22023', 'invalid packet content',
  'an empty packet is refused');
select extensions.throws_ok($$select rush.update_screening_packet_content('in-pk', '{"responses":[{}]}')$$, '22023', 'invalid response content',
  'a response without a question and answer is refused');
select extensions.lives_ok($$select rush.update_screening_packet_content('in-pk', '{"responses":[{"question":"Q","answer":"A"}]}')$$,
  'a complete packet saves');

-- Identity sync
set local role postgres;
update rush.profiles set active = false where id = 'a3000000-0000-4000-8000-000000000003';
set local "request.jwt.claims" = '{"role":"service_role"}';
set local "request.jwt.claim.role" = 'service_role';
set local role service_role;
select rush.ensure_external_identity('http://127.0.0.1:54321/auth/v1', 'a3000000-0000-4000-8000-000000000003', 'inwalkup@umich.edu', 'Renamed');
set local role postgres;
select extensions.is((select display_name from rush.profiles where id = 'a3000000-0000-4000-8000-000000000003'), 'Renamed',
  'a sync still updates the profile');
select extensions.is((select active from rush.profiles where id = 'a3000000-0000-4000-8000-000000000003'), false,
  'a sync leaves a deactivated profile off');

select * from extensions.finish();
rollback;
