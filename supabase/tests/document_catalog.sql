begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(27);

insert into auth.users (id, email, raw_user_meta_data)
values
  ('db000000-0000-4000-8000-000000000001', 'synthetic-catalog@example.invalid', '{"display_name":"Synthetic applicant"}'),
  ('db000000-0000-4000-8000-000000000004', 'synthetic-reviewer@example.invalid', '{"display_name":"Synthetic reviewer"}');
insert into rush.auth_identities (issuer, subject, app_user_id)
values
  ('https://document-catalog.example.invalid', 'synthetic-applicant', 'db000000-0000-4000-8000-000000000001'),
  ('https://document-catalog.example.invalid', 'synthetic-reviewer', 'db000000-0000-4000-8000-000000000004');
insert into rush.rush_cycles (id, name, status) values ('document-fixture', 'Synthetic archived cycle', 'CLOSED');
insert into rush.pnms(id, auth_user_id, name, contact, normalized_contact)
values ('document-person', 'db000000-0000-4000-8000-000000000001', 'Synthetic applicant', 'synthetic-catalog@example.invalid', 'synthetic-catalog@example.invalid');
insert into rush.applications (id, pnm_id, cycle_id, status, headshot_storage_path)
values ('document-application', 'document-person', 'document-fixture', 'SUBMITTED', 'db000000-0000-4000-8000-000000000001/document-fixture/db000000-0000-4000-8000-000000000002.webp');

select extensions.ok(not has_table_privilege('authenticated', 'rush.documents', 'SELECT'), 'file metadata stays behind scoped RPCs');
select extensions.ok(not has_function_privilege('authenticated', 'rush.document_is_attached(text,text,text)', 'EXECUTE'), 'the raw lookup is internal');
select extensions.ok(not has_function_privilege('authenticated', 'rush.resolve_document_read(text,text)', 'EXECUTE'), 'callers cannot choose a document audience');
select extensions.is(
  (select bucket || ':' || state from rush.documents where kind = 'HEADSHOT' and application_id = 'document-application'),
  'candidate-photos:ATTACHED', 'an existing-style headshot pointer creates an attached catalog record'
);
update rush.applications set headshot_storage_path = 'db000000-0000-4000-8000-000000000001/document-fixture/db000000-0000-4000-8000-000000000003.jpg' where id = 'document-application';
select extensions.is(
  (select state from rush.documents where object_path = 'db000000-0000-4000-8000-000000000001/document-fixture/db000000-0000-4000-8000-000000000002.webp'), 'SUPERSEDED',
  'replacing the headshot supersedes the first file'
);
select extensions.ok(rush.document_is_attached('document-application', 'HEADSHOT', 'db000000-0000-4000-8000-000000000001/document-fixture/db000000-0000-4000-8000-000000000003.jpg'), 'the replacement is attached');

insert into rush.application_documents (id, owner_user_id, cycle_id, object_path, original_filename, declared_size)
values ('document-resume', 'db000000-0000-4000-8000-000000000001', 'document-fixture',
  'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf', 'resume.pdf', 1200);
select extensions.is((select state from rush.documents where id = 'resume:document-resume'), 'UPLOADING', 'a pending resume enters the same lifecycle');
set local "request.jwt.claims" = '{"iss":"https://document-catalog.example.invalid","sub":"synthetic-applicant","role":"authenticated"}';
set local role authenticated;
select extensions.ok(rush.can_read_resume_storage('db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf'), 'applicants keep Storage access to their own pending upload');
select extensions.is(rush.my_ready_resume(null), null::jsonb, 'a pending resume cannot be previewed');
set local role postgres;
update rush.application_documents set status = 'READY', ready_at = now(), verified_size = 1200 where id = 'document-resume';
select extensions.is((select state from rush.documents where id = 'resume:document-resume'), 'VALIDATED', 'validation mirrors to the catalog');
set local "request.jwt.claims" = '{"iss":"https://document-catalog.example.invalid","sub":"synthetic-applicant","role":"authenticated"}';
set local role authenticated;
select extensions.is(rush.my_ready_resume(null)->>'documentId', 'document-resume', 'applicants still resolve their own validated resume');
set local role postgres;

update rush.application_documents set status = 'ATTACHED', application_id = 'document-application' where id = 'document-resume';
update rush.applications set resume_storage_path = 'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf' where id = 'document-application';
select extensions.ok(rush.document_is_attached('document-application', 'RESUME',
  'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf'), 'the attached resume resolves for its application');
select extensions.ok(not rush.document_is_attached('other-application', 'RESUME',
  'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf'), 'a path alone cannot resolve against another application');

insert into rush.memberships (user_id, cycle_id, role)
values ('db000000-0000-4000-8000-000000000004', 'document-fixture', 'RECRUITMENT_COMMITTEE');
insert into rush.rounds (id, cycle_id, kind, name, weight)
values ('document-round', 'document-fixture', 'APPLICATION_SCREEN', 'Synthetic screening', 0);
insert into rush.rubrics (id, round_id, version) values ('document-rubric', 'document-round', 1);
insert into rush.screening_batches (id, cycle_id, rubric_id, status, created_by)
values ('document-batch', 'document-fixture', 'document-rubric', 'PUBLISHED', 'db000000-0000-4000-8000-000000000004');
insert into rush.screening_packets (id, batch_id, application_id, candidate_code, content, content_hash)
values ('document-packet', 'document-batch', 'document-application', 'Synthetic candidate', '{}', 'synthetic-content');
insert into rush.screening_reviewers (batch_id, reviewer_id)
values ('document-batch', 'db000000-0000-4000-8000-000000000004');
insert into rush.screening_assignments (id, packet_id, reviewer_id)
values ('document-assignment', 'document-packet', 'db000000-0000-4000-8000-000000000004');
insert into storage.objects (bucket_id, name)
values ('resumes', 'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf');

set local "request.jwt.claims" = '{"iss":"https://document-catalog.example.invalid","sub":"synthetic-reviewer","role":"authenticated"}';
set local role authenticated;
select extensions.is(rush.authorize_screening_resume('document-assignment'),
  'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf', 'the assigned screening review can resolve its attachment');
select extensions.is((select count(*) from storage.objects where name = 'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf'),
  0::bigint, 'the assignment does not grant direct resume Storage reads');
select extensions.throws_ok($$select rush.authorize_resume_access('document-application')$$,
  '42501', 'forbidden', 'the same reviewer lacks general candidate access in this closed cycle');
set local role postgres;
select extensions.is((select count(*) from rush.audit_events where resource_id = 'document-assignment' and action = 'SCREENING_RESUME_VIEWED'),
  1::bigint, 'a screening preview records an assignment-scoped event');
update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
update rush.rush_cycles set status = 'IN_PROCESS' where id = 'document-fixture';
set local role authenticated;
select extensions.is((select count(*) from storage.objects where name = 'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf'),
  0::bigint, 'active screening membership takes precedence over general committee Storage access');
select extensions.throws_ok($$select rush.authorize_resume_access('document-application')$$,
  '42501', 'forbidden', 'an active screening reviewer must use their assigned preview');
set local role postgres;
update rush.screening_reviewers set active = false where batch_id = 'document-batch';
set local role authenticated;
select extensions.is((select count(*) from storage.objects where name = 'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf'),
  1::bigint, 'other authorized committee staff retain Storage compatibility');
select extensions.is(rush.authorize_resume_access('document-application'),
  'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf', 'other authorized committee staff can preview the resume');
set local role postgres;
update rush.screening_reviewers set active = true where batch_id = 'document-batch';
insert into rush.conflict_declarations(application_id, declarer_id, reason)
values ('document-application', 'db000000-0000-4000-8000-000000000004', 'Synthetic conflict');
set local role authenticated;
select extensions.throws_ok($$select rush.authorize_screening_resume('document-assignment')$$,
  '42501', 'forbidden', 'the same assignment cannot authorize a conflicted reviewer');
set local "request.jwt.claims" = '{"iss":"https://document-catalog.example.invalid","sub":"synthetic-applicant","role":"authenticated"}';
select extensions.throws_ok($$select rush.authorize_screening_resume('document-assignment')$$,
  'P0002', 'assignment not found', 'the application owner cannot use another reviewer’s assignment');
select extensions.is((select count(*) from storage.objects where name = 'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf'),
  1::bigint, 'the applicant can still read their attached Storage object');
set local role postgres;
update rush.application_documents set status = 'DELETED', deleted_at = now() where id = 'document-resume';
select extensions.is((select state from rush.documents where id = 'resume:document-resume'), 'PURGED', 'purged resumes are recorded without granting reads');
set local role authenticated;
select extensions.is(rush.my_ready_resume(null), null::jsonb, 'the applicant cannot read a purged resume');
set local role postgres;
delete from rush.applications where id = 'document-application';
select extensions.is((select count(*) from rush.documents where cycle_id = 'document-fixture'), 0::bigint, 'application removal also clears its catalog records');

select extensions.finish();
rollback;
