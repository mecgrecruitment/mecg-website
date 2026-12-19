begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(13);

insert into auth.users (id, email, raw_user_meta_data)
values ('db000000-0000-4000-8000-000000000001', 'synthetic-catalog@example.invalid', '{"display_name":"Synthetic applicant"}');
insert into rush.auth_identities (issuer, subject, app_user_id)
values ('https://document-catalog.example.invalid', 'synthetic-applicant', 'db000000-0000-4000-8000-000000000001');
insert into rush.rush_cycles (id, name, status) values ('document-fixture', 'Synthetic archived cycle', 'CLOSED');
insert into rush.pnms(id, auth_user_id, name, contact, normalized_contact)
values ('document-person', 'db000000-0000-4000-8000-000000000001', 'Synthetic applicant', 'synthetic-catalog@example.invalid', 'synthetic-catalog@example.invalid');
insert into rush.applications (id, pnm_id, cycle_id, status, headshot_storage_path)
values ('document-application', 'document-person', 'document-fixture', 'SUBMITTED', 'db000000-0000-4000-8000-000000000001/document-fixture/db000000-0000-4000-8000-000000000002.webp');

select extensions.ok(not has_table_privilege('authenticated', 'rush.documents', 'SELECT'), 'file metadata stays behind scoped RPCs');
select extensions.ok(not has_function_privilege('authenticated', 'rush.document_is_attached(text,text,text)', 'EXECUTE'), 'the raw lookup is internal');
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
update rush.application_documents set status = 'READY', ready_at = now(), verified_size = 1200 where id = 'document-resume';
select extensions.is((select state from rush.documents where id = 'resume:document-resume'), 'VALIDATED', 'validation mirrors to the catalog');
set local "request.jwt.claims" = '{"iss":"https://document-catalog.example.invalid","sub":"synthetic-applicant","role":"authenticated"}';
set local role authenticated;
select extensions.is(rush.my_ready_resume(null)->>'documentId', 'document-resume', 'applicants still resolve their own validated resume');
set local role postgres;

update rush.application_documents set status = 'ATTACHED', application_id = 'document-application' where id = 'document-resume';
select extensions.ok(rush.document_is_attached('document-application', 'RESUME',
  'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf'), 'the attached resume resolves for its application');
select extensions.ok(not rush.document_is_attached('other-application', 'RESUME',
  'db000000-0000-4000-8000-000000000001/document-fixture/resume.pdf'), 'a path alone cannot resolve against another application');
update rush.application_documents set status = 'DELETED', deleted_at = now() where id = 'document-resume';
select extensions.is((select state from rush.documents where id = 'resume:document-resume'), 'PURGED', 'purged resumes are recorded without granting reads');
set local role authenticated;
select extensions.is(rush.my_ready_resume(null), null::jsonb, 'the applicant cannot read a purged resume');
set local role postgres;
delete from rush.applications where id = 'document-application';
select extensions.is((select count(*) from rush.documents where cycle_id = 'document-fixture'), 0::bigint, 'application removal also clears its catalog records');

select extensions.finish();
rollback;
