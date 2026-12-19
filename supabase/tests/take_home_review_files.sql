begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(16);

insert into auth.users(id, email, raw_user_meta_data) values
  ('de000000-0000-4000-8000-000000000001', 'synthetic-take-home-reviewer@example.invalid', '{"display_name":"Synthetic reviewer"}'),
  ('de000000-0000-4000-8000-000000000002', 'synthetic-take-home-peer@example.invalid', '{"display_name":"Synthetic peer"}');
insert into rush.auth_identities(issuer, subject, app_user_id) values
  ('https://take-home-fixture.example.invalid', 'synthetic-reviewer', 'de000000-0000-4000-8000-000000000001'),
  ('https://take-home-fixture.example.invalid', 'synthetic-peer', 'de000000-0000-4000-8000-000000000002');

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id,name,status) values ('take-home-fixture', 'Synthetic take-home cycle', 'OPEN');
insert into rush.memberships(user_id,cycle_id,role) values
  ('de000000-0000-4000-8000-000000000001', 'take-home-fixture', 'MEMBER'),
  ('de000000-0000-4000-8000-000000000002', 'take-home-fixture', 'MEMBER');
insert into rush.pnms(id,name,contact,normalized_contact) values
  ('take-home-person-a', 'Synthetic applicant A', 'synthetic-take-home-a@example.invalid', 'synthetic-take-home-a@example.invalid'),
  ('take-home-person-b', 'Synthetic applicant B', 'synthetic-take-home-b@example.invalid', 'synthetic-take-home-b@example.invalid');
insert into rush.applications(id,pnm_id,cycle_id,status) values
  ('take-home-application-a','take-home-person-a','take-home-fixture','SUBMITTED'),
  ('take-home-application-b','take-home-person-b','take-home-fixture','SUBMITTED');
insert into rush.rounds(id,cycle_id,kind,name,status,weight) values
  ('take-home-round','take-home-fixture','TAKE_HOME','Synthetic take-home','ACTIVE',0),
  ('take-home-other-round','take-home-fixture','OTHER','Synthetic other stage','ACTIVE',0);
insert into rush.rubrics(id,round_id,version,minimum_observed_criteria) values
  ('take-home-rubric','take-home-round',1,1), ('take-home-other-rubric','take-home-other-round',1,1);
insert into rush.rubric_criteria(id,rubric_id,key,name,weight,required,position)
values ('take-home-observation','take-home-rubric','observation','Synthetic observation',100,true,1);
insert into rush.round_participations(id,round_id,application_id,rubric_id,required_evaluators,assignment_policy,advanced_by) values
  ('take-home-enrollment-a','take-home-round','take-home-application-a','take-home-rubric',1,'{}','de000000-0000-4000-8000-000000000001'),
  ('take-home-enrollment-b','take-home-round','take-home-application-b','take-home-rubric',1,'{}','de000000-0000-4000-8000-000000000001'),
  ('take-home-other-enrollment','take-home-other-round','take-home-application-a','take-home-other-rubric',1,'{}','de000000-0000-4000-8000-000000000001');
insert into rush.evaluation_assignments(id,round_id,application_id,evaluator_id) values
  ('take-home-assignment-a','take-home-round','take-home-application-a','de000000-0000-4000-8000-000000000001'),
  ('take-home-assignment-b','take-home-round','take-home-application-b','de000000-0000-4000-8000-000000000002');
insert into rush.round_calibration_acknowledgements(round_id,rubric_id,evaluator_id)
values ('take-home-round','take-home-rubric','de000000-0000-4000-8000-000000000001');

insert into rush.documents(id,kind,object_path,cycle_id,application_id,stage_enrollment_id,file_name,state) values
  ('take-home-file-a','TAKE_HOME','synthetic/take-home/a','take-home-fixture','take-home-application-a','take-home-enrollment-a','Synthetic evidence A','ATTACHED'),
  ('take-home-file-a2','TAKE_HOME','synthetic/take-home/a2','take-home-fixture','take-home-application-a','take-home-enrollment-a','Synthetic supporting file','ATTACHED'),
  ('take-home-file-b','TAKE_HOME','synthetic/take-home/b','take-home-fixture','take-home-application-b','take-home-enrollment-b','Synthetic evidence B','ATTACHED'),
  ('take-home-file-old','TAKE_HOME','synthetic/take-home/old','take-home-fixture','take-home-application-a','take-home-enrollment-a','Synthetic older evidence','SUPERSEDED');
insert into storage.objects (bucket_id,name) values ('take-home','synthetic/take-home/a');

select extensions.ok((select not public from storage.buckets where id = 'take-home'), 'the shared take-home bucket is private');
select extensions.ok(not has_function_privilege('authenticated','rush.take_home_review_files(text,text)','EXECUTE'), 'reviewers cannot call the raw catalog projection');
select extensions.ok(not has_function_privilege('anon','rush.list_take_home_review_files(text)','EXECUTE'), 'anonymous users cannot list submissions');
select extensions.throws_ok($$update rush.documents set stage_enrollment_id = 'take-home-enrollment-b' where id = 'take-home-file-a'$$,
  '23514', 'take-home document must belong to the application’s stage enrollment', 'a file cannot be reassigned to another applicant');
select extensions.throws_ok($$update rush.documents set stage_enrollment_id = 'take-home-other-enrollment' where id = 'take-home-file-a'$$,
  '23514', 'take-home document must belong to the application’s stage enrollment', 'an enrollment in another stage cannot accept take-home evidence');

set local "request.jwt.claims" = '{"iss":"https://take-home-fixture.example.invalid","sub":"synthetic-reviewer","role":"authenticated"}';
set local role authenticated;
select extensions.is((select jsonb_agg(to_jsonb(f) order by document_id) from rush.list_take_home_review_files('take-home-assignment-a') f),
  '[{"document_id":"take-home-file-a","file_name":"Synthetic evidence A"},{"document_id":"take-home-file-a2","file_name":"Synthetic supporting file"}]'::jsonb,
  'the assignment lists only the current files and their display names');
select extensions.is((select object_path from rush.authorize_take_home_review_file('take-home-assignment-a','take-home-file-a')),
  'synthetic/take-home/a', 'the assignment authorizes the exact file');
select extensions.is((select count(*) from storage.objects where bucket_id = 'take-home'), 0::bigint, 'reviewers cannot read Storage directly');
select extensions.throws_ok($$select rush.authorize_take_home_review_file('take-home-assignment-a','take-home-file-b')$$,
  'P0002', 'submission file not found', 'a guessed document ID cannot extend assignment access');
select extensions.throws_ok($$select rush.authorize_take_home_review_file('take-home-assignment-a','take-home-file-old')$$,
  'P0002', 'submission file not found', 'superseded evidence cannot be downloaded');

set local "request.jwt.claims" = '{"iss":"https://take-home-fixture.example.invalid","sub":"synthetic-peer","role":"authenticated"}';
select extensions.throws_ok($$select * from rush.list_take_home_review_files('take-home-assignment-a')$$,
  'P0002', 'assignment not found', 'a peer in the same stage cannot use a different reviewer assignment');

set local role postgres;
insert into rush.conflict_declarations(application_id,declarer_id,reason)
values ('take-home-application-a','de000000-0000-4000-8000-000000000001','Synthetic conflict');
set local "request.jwt.claims" = '{"iss":"https://take-home-fixture.example.invalid","sub":"synthetic-reviewer","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.authorize_take_home_review_file('take-home-assignment-a','take-home-file-a')$$,
  '42501', 'conflict declared', 'a reviewer with a conflict cannot download previously authorized evidence');

set local role postgres;
delete from rush.conflict_declarations where application_id = 'take-home-application-a';
set local role authenticated;
select extensions.is(rush.submit_evaluation_v2('take-home-assignment-a',
  '[{"criterionId":"take-home-observation","score":4,"note":"Synthetic observation"}]','Synthetic completed assessment',null)->>'kind',
  'submitted', 'the assigned reviewer submits through the shared assessment API');
select extensions.throws_ok($$select * from rush.list_take_home_review_files('take-home-assignment-a')$$,
  'P0002', 'take-home review is unavailable', 'the grading workspace closes after submission');

set local role postgres;
select extensions.is((select status::text from rush.assessments where assignment_id = 'take-home-assignment-a' and source = 'evaluation'),
  'SUBMITTED', 'take-home observations persist in the common assessment store');
select extensions.is((select count(*) from rush.audit_events where resource_id = 'take-home-file-a' and action = 'TAKE_HOME_FILE_VIEWED'),
  1::bigint, 'only successful document authorizations record a view');
select extensions.finish();
rollback;
