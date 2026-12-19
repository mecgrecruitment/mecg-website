begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(28);

insert into auth.users (id, email, raw_user_meta_data)
values ('da000000-0000-4000-8000-000000000001', 'synthetic-headshot@example.invalid',
  '{"display_name":"Synthetic headshot applicant"}');
insert into rush.auth_identities (issuer, subject, app_user_id)
values ('https://headshot-fixture.example.invalid', 'synthetic-applicant', 'da000000-0000-4000-8000-000000000001');
update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles (id, name, status) values ('headshot-fixture', 'Synthetic photo cycle', 'OPEN');
insert into rush.pnms (id, auth_user_id, name, contact, normalized_contact)
values ('headshot-person', 'da000000-0000-4000-8000-000000000001',
  'Synthetic photo applicant', 'synthetic-headshot@example.invalid', 'synthetic-headshot@example.invalid');
insert into rush.applications (id, pnm_id, cycle_id, status)
values ('headshot-application', 'headshot-person', 'headshot-fixture', 'DRAFT');

create temp table photo_paths (kind text primary key, path text not null);
grant select, insert on photo_paths to authenticated;
grant select on photo_paths to service_role;

set local "request.jwt.claims" = '{"iss":"https://headshot-fixture.example.invalid","sub":"synthetic-applicant","role":"authenticated"}';
set local role authenticated;
insert into photo_paths values ('first', rush.begin_headshot_upload()->>'path');
insert into photo_paths values ('replacement', rush.begin_headshot_upload('jpg')->>'path');
insert into photo_paths values ('declined', rush.begin_headshot_upload()->>'path');
select extensions.throws_ok(
  $$select rush.attach_headshot((select path from photo_paths where kind = 'first'))$$,
  'P0002', 'headshot upload not found', 'a reserved path still requires an object');
select extensions.ok(not has_function_privilege('authenticated', 'rush.prepare_headshot_removal(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.confirm_headshot_removal(text)', 'EXECUTE'),
  'only the server can retire uploads and record a purge');
select extensions.ok(not has_function_privilege('authenticated', 'rush.headshot_cleanup_target(uuid,uuid)', 'EXECUTE'),
  'applicants cannot resolve private Storage keys from jobs');

set local role postgres;
select extensions.is(
  (select count(*)::integer from rush.documents d join photo_paths p on p.path = d.object_path
   where d.kind = 'HEADSHOT' and d.state = 'UPLOADING' and d.upload_started_at is not null
     and d.application_id = 'headshot-application'), 3, 'upload reservation creates scoped catalogue rows');
insert into storage.objects (bucket_id, name) select 'candidate-photos', path from photo_paths;
set local role authenticated;
select extensions.is(
  rush.attach_headshot((select path from photo_paths where kind = 'first'))->>'previousPath',
  null::text, 'the first upload attaches without retiring a photo');
select extensions.is(
  rush.attach_headshot((select path from photo_paths where kind = 'first'))->>'previousPath',
  null::text, 'replaying the attachment never requests deletion of the current object');
select extensions.is(
  rush.attach_headshot((select path from photo_paths where kind = 'replacement'))->>'previousPath',
  (select path from photo_paths where kind = 'first'), 'the replacement retires the first object');
select extensions.throws_ok(
  $$select rush.attach_headshot((select path from photo_paths where kind = 'first'))$$,
  '55000', 'headshot upload is no longer pending', 'a retired path cannot be reattached');

set local role service_role;
select extensions.is(rush.prepare_headshot_removal((select path from photo_paths where kind = 'replacement')),
  false, 'the cleanup service cannot retire the current file');
select extensions.is(rush.prepare_headshot_removal((select path from photo_paths where kind = 'first')),
  true, 'the cleanup service can remove a superseded file');
select extensions.is(rush.confirm_headshot_removal((select path from photo_paths where kind = 'first')),
  false, 'the catalogue must not claim purge while Storage still has the object');
select extensions.is(rush.prepare_headshot_removal((select path from photo_paths where kind = 'declined')),
  true, 'the cleanup service can retire a failed upload before removing it');

set local role authenticated;
select extensions.throws_ok(
  $$select rush.attach_headshot((select path from photo_paths where kind = 'declined'))$$,
  '55000', 'headshot upload is no longer pending', 'cleanup also rules out a racing attach of a failed upload');

set local role postgres;
select extensions.results_eq(
  $$select p.kind, d.state from rush.documents d join photo_paths p on p.path = d.object_path order by p.kind$$,
  $$values ('declined'::text, 'REJECTED'::text), ('first', 'SUPERSEDED'), ('replacement', 'ATTACHED')$$,
  'the database distinguishes discarded, replaced and current files');
select extensions.throws_ok(
  $$update rush.applications set headshot_storage_path = (select path from photo_paths where kind = 'first')
    where id = 'headshot-application'$$,
  '55000', 'headshot upload is no longer pending', 'the legacy pointer cannot revive a retired headshot');
select extensions.results_eq(
  $$select p.kind from rush.job j
    join rush.documents d on d.id = j.payload->>'document_id'
    join photo_paths p on p.path = d.object_path
    where j.kind = 'storage.headshot_cleanup' and j.payload->>'cycle_id' = 'headshot-fixture'
    order by p.kind$$,
  $$values ('declined'::text), ('first')$$,
  'the two retirement transactions queue exactly one job per object');
select extensions.is(
  (select max(d.object_path) from rush.documents d join rush.job j on j.payload->>'document_id' = d.id
   where rush.headshot_cleanup_target(j.id, gen_random_uuid()) is not null),
  null::text, 'an unclaimed job cannot resolve anything');
create temp table claimed_headshots as
select id, lease_token, payload->>'document_id' as document_id
from rush.job_claim(array['storage.headshot_cleanup']);
select extensions.results_eq(
  $$select p.kind from claimed_headshots j join photo_paths p on p.path = rush.headshot_cleanup_target(j.id, j.lease_token)
    order by p.kind$$,
  $$values ('declined'::text), ('first')$$, 'active leases resolve only the retired objects');
select extensions.is(
  (select count(*)::integer from claimed_headshots j where rush.headshot_cleanup_target(j.id, gen_random_uuid()) is not null),
  0, 'a mismatched lease token cannot retrieve a Storage path');
update rush.job set lease_until = now() - interval '1 second' where id in (select id from claimed_headshots);
select extensions.is(
  (select count(*)::integer from claimed_headshots j where rush.headshot_cleanup_target(j.id, j.lease_token) is not null),
  0, 'an expired lease cannot retrieve a Storage path');
-- Simulate successful removal through the Storage API in this rolled-back test.
set local storage.allow_delete_query = 'true';
delete from storage.objects
where bucket_id = 'candidate-photos' and name in (select path from photo_paths where kind in ('first', 'declined'));
set local role service_role;
select extensions.is(rush.confirm_headshot_removal((select path from photo_paths where kind = 'first')),
  true, 'the service confirms a superseded object is gone');
select extensions.is(rush.confirm_headshot_removal((select path from photo_paths where kind = 'declined')),
  true, 'the service confirms a failed object is gone');
select extensions.is(rush.confirm_headshot_removal((select path from photo_paths where kind = 'declined')),
  true, 'the purge confirmation can be replayed');
set local role postgres;
select extensions.is(
  (select count(*)::integer from rush.job_claim(array['storage.headshot_cleanup']) j
   where rush.headshot_cleanup_target(j.id, j.lease_token) is not null),
  0, 'a newly claimed retry has no work after the object is confirmed purged');
select extensions.results_eq(
  $$select p.kind, d.state from rush.documents d join photo_paths p on p.path = d.object_path order by p.kind$$,
  $$values ('declined'::text, 'PURGED'::text), ('first', 'PURGED'), ('replacement', 'ATTACHED')$$,
  'purged records remain in the catalogue without an active object');
select extensions.is(
  (select headshot_storage_path from rush.applications where id = 'headshot-application'),
  (select path from photo_paths where kind = 'replacement'), 'the current application points only to the replacement');

set local role authenticated;
select extensions.lives_ok(
  $$select rush.begin_headshot_upload() from generate_series(1, 7)$$,
  'the applicant can reserve additional photos within the upload limit');
select extensions.throws_ok(
  $$select rush.begin_headshot_upload()$$,
  '55000', 'upload limit reached', 'unattached reservations count toward the upload limit');
select * from extensions.finish();
rollback;
