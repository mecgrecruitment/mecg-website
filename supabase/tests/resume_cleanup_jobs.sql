begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(13);

insert into auth.users (id, email, raw_user_meta_data)
values ('d9000000-0000-4000-8000-000000000001', 'synthetic-resume-cleanup@example.invalid',
  '{"display_name":"Synthetic résumé applicant"}');
insert into rush.rush_cycles (id, name, status)
values ('resume-cleanup-fixture', 'Synthetic résumé cleanup cycle', 'CLOSED');

create temp table resume_cleanup_fixture (label text primary key, id text not null, path text not null, created_at timestamptz not null);
insert into resume_cleanup_fixture
select label, id, 'd9000000-0000-4000-8000-000000000001/resume-cleanup-fixture/' || filename, created_at
from (values
  ('cancelled',  'd9000000-0000-4000-8000-000000000010', 'd9000000-0000-4000-8000-000000000010.pdf', now()),
  ('old ready',  'd9000000-0000-4000-8000-000000000011', 'd9000000-0000-4000-8000-000000000011.pdf', now() - interval '5 hours'),
  ('replacement','d9000000-0000-4000-8000-000000000012','d9000000-0000-4000-8000-000000000012.pdf', now()),
  ('legacy',     'd9000000-0000-4000-8000-000000000013', 'resume.pdf', now() - interval '5 hours')
) files(label, id, filename, created_at);
insert into rush.application_documents (id, object_path, owner_user_id, cycle_id, original_filename, declared_size, created_at)
select id, path, 'd9000000-0000-4000-8000-000000000001', 'resume-cleanup-fixture', 'synthetic.pdf', 300, created_at
from resume_cleanup_fixture;
insert into storage.objects (bucket_id, name) select 'resumes', path from resume_cleanup_fixture;

update rush.application_documents set status = 'READY', ready_at = now(), verified_size = 300
where id = (select id from resume_cleanup_fixture where label = 'old ready');
update rush.application_documents set status = 'SUPERSEDED' where id = (select id from resume_cleanup_fixture where label = 'old ready');
update rush.application_documents set status = 'READY', ready_at = now(), verified_size = 300
where id = (select id from resume_cleanup_fixture where label = 'replacement');
update rush.application_documents set status = 'REJECTED' where id in (
  select id from resume_cleanup_fixture where label in ('cancelled', 'legacy')
);

select extensions.results_eq(
  $$select x.label from rush.job j join resume_cleanup_fixture x on x.id = j.payload->>'document_id'
    where j.kind = 'storage.resume_cleanup' and j.payload->>'cycle_id' = 'resume-cleanup-fixture' order by x.label$$,
  $$values ('cancelled'::text), ('old ready')$$, 'only retired per-upload keys enter the cleanup queue');
select extensions.is(
  (select j.run_at from rush.job j join resume_cleanup_fixture x on x.id = j.payload->>'document_id' where x.label = 'cancelled'),
  now() + interval '4 hours', 'a cancelled upload waits through the signed upload window and grace period');
select extensions.ok(not has_function_privilege('authenticated', 'rush.resume_cleanup_target(uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.confirm_resume_removal(text)', 'EXECUTE'),
  'applicants cannot authorize or confirm background removal');
select extensions.throws_ok(
  $$update rush.application_documents set status = 'READY' where id = (select id from resume_cleanup_fixture where label = 'old ready')$$,
  '55000', 'resume upload is no longer pending', 'a superseded per-upload key cannot return to the ready state');

create temp table resume_claims as
select id, lease_token, payload->>'document_id' as document_id from rush.job_claim(array['storage.resume_cleanup']);
select extensions.results_eq(
  $$select x.label from resume_claims j join resume_cleanup_fixture x on x.id = j.document_id$$,
  $$values ('old ready'::text)$$, 'the worker can only claim the superseded upload already past the grace period');
select extensions.is(
  (select rush.resume_cleanup_target(id, lease_token) from resume_claims),
  (select path from resume_cleanup_fixture where label = 'old ready'), 'the correct lease resolves the retired key');
select extensions.is(
  (select rush.resume_cleanup_target(id, gen_random_uuid()) from resume_claims),
  null::text, 'a mismatched lease cannot resolve the key');
select extensions.is(rush.confirm_resume_removal((select path from resume_cleanup_fixture where label = 'old ready')),
  false, 'the database does not record a purge while Storage still has the file');

update rush.job set run_at = now() where kind = 'storage.resume_cleanup'
and payload->>'document_id' = (select id from resume_cleanup_fixture where label = 'cancelled');
create temp table premature_resume_claim as
select id, lease_token from rush.job_claim(array['storage.resume_cleanup']);
select extensions.is(
  (select rush.resume_cleanup_target(id, lease_token) from premature_resume_claim),
  null::text, 'the resolver independently enforces the grace period even when manually queued early');

-- Simulate the Storage API removing the old file in this rolled-back test.
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'resumes' and name = (select path from resume_cleanup_fixture where label = 'old ready');
select extensions.is(rush.confirm_resume_removal((select path from resume_cleanup_fixture where label = 'old ready')),
  true, 'the worker can confirm a removed object');
select extensions.is(rush.confirm_resume_removal((select path from resume_cleanup_fixture where label = 'old ready')),
  true, 'the worker can replay removal confirmation');
select extensions.results_eq(
  $$select x.label, a.status, d.state from resume_cleanup_fixture x
    join rush.application_documents a on a.id = x.id join rush.documents d on d.id = 'resume:' || x.id order by x.label$$,
  $$values ('cancelled'::text, 'REJECTED'::text, 'REJECTED'::text), ('legacy', 'REJECTED', 'REJECTED'),
    ('old ready', 'DELETED', 'PURGED'), ('replacement', 'READY', 'VALIDATED')$$,
  'only the confirmed file becomes purged in both stores');
select extensions.is(
  (select count(*)::integer from storage.objects o join resume_cleanup_fixture x on x.path = o.name where o.bucket_id = 'resumes'),
  3, 'the pending cleanup, replacement and legacy object remain in Storage');
select * from extensions.finish();
rollback;
