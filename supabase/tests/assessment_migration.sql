begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(28);

-- Synthetic draft, submitted, and corrected work in both legacy stores.
insert into auth.users (id, email, raw_user_meta_data) values
  ('ac000000-0000-4000-8000-000000000001', 'assessment-one@example.invalid', '{"display_name":"Synthetic reviewer one"}'),
  ('ac000000-0000-4000-8000-000000000002', 'assessment-two@example.invalid', '{"display_name":"Synthetic reviewer two"}');
insert into rush.rush_cycles (id, name, status)
values ('assessment-fixture', 'Synthetic assessment cycle', 'CLOSED');
insert into rush.pnms (id, name, contact, normalized_contact)
values ('assessment-person', 'Synthetic applicant', 'assessment-applicant@example.invalid', 'assessment-applicant@example.invalid');
insert into rush.applications (id, pnm_id, cycle_id, status)
values ('assessment-applicant', 'assessment-person', 'assessment-fixture', 'SUBMITTED');
insert into rush.rounds (id, cycle_id, kind, name, status, weight) values
  ('assessment-interview', 'assessment-fixture', 'GROUP_CASE', 'Synthetic interview', 'ACTIVE', 40),
  ('assessment-screen', 'assessment-fixture', 'APPLICATION_SCREEN', 'Synthetic screening', 'ACTIVE', 0);
insert into rush.rubrics (id, round_id, version, minimum_observed_criteria) values
  ('assessment-interview-rubric', 'assessment-interview', 1, 1),
  ('assessment-screen-rubric', 'assessment-screen', 1, 1);
insert into rush.rubric_criteria (id, rubric_id, key, name, weight, required, position) values
  ('assessment-observation', 'assessment-interview-rubric', 'observation', 'Observation', 100, true, 1),
  ('assessment-application', 'assessment-screen-rubric', 'written', 'Written response', 100, true, 1);
insert into rush.evaluation_assignments (id, round_id, application_id, evaluator_id) values
  ('assessment-written', 'assessment-interview', 'assessment-applicant', 'ac000000-0000-4000-8000-000000000001'),
  ('assessment-writing', 'assessment-interview', 'assessment-applicant', 'ac000000-0000-4000-8000-000000000002');
insert into rush.round_calibration_acknowledgements (round_id, rubric_id, evaluator_id)
values ('assessment-interview', 'assessment-interview-rubric', 'ac000000-0000-4000-8000-000000000001');
insert into rush.evaluation_drafts (assignment_id, evaluator_id, rubric_id, ratings, evidence, revision, mutation_id, confirmed_result)
values ('assessment-writing', 'ac000000-0000-4000-8000-000000000002', 'assessment-interview-rubric',
  '[{"criterionId":"assessment-observation","score":"","note":"Synthetic draft note"}]', 'Draft evidence',
  'ac000000-0000-4000-8000-000000000003', 'ac000000-0000-4000-8000-000000000004', '{"kind":"saved"}');
insert into rush.evaluations (id, assignment_id, evaluator_id, rubric_id, version, status, evidence, submitted_at, supersedes_id)
values
  ('assessment-interview-v1', 'assessment-written', 'ac000000-0000-4000-8000-000000000001',
   'assessment-interview-rubric', 1, 'SUPERSEDED', 'Original observation', now(), null),
  ('assessment-interview-v2', 'assessment-written', 'ac000000-0000-4000-8000-000000000001',
   'assessment-interview-rubric', 2, 'SUBMITTED', 'Corrected observation', now(), 'assessment-interview-v1');
insert into rush.criterion_ratings (id, evaluation_id, criterion_id, score, note)
values ('assessment-observation-rating', 'assessment-interview-v2', 'assessment-observation', 4, 'Synthetic evaluation note');

insert into rush.screening_batches (id, cycle_id, rubric_id, status, created_by)
values ('assessment-batch', 'assessment-fixture', 'assessment-screen-rubric', 'PUBLISHED', 'ac000000-0000-4000-8000-000000000001');
insert into rush.screening_packets (id, batch_id, application_id, candidate_code, content, content_hash)
values ('assessment-packet', 'assessment-batch', 'assessment-applicant', 'Synthetic code', '{}', 'synthetic-hash');
insert into rush.screening_assignments (id, packet_id, reviewer_id, status) values
  ('assessment-screened', 'assessment-packet', 'ac000000-0000-4000-8000-000000000001', 'SUBMITTED'),
  ('assessment-screening', 'assessment-packet', 'ac000000-0000-4000-8000-000000000002', 'ASSIGNED');
insert into rush.screening_review_drafts (assignment_id, reviewer_id, rubric_id, ratings, evidence, recommendation)
values ('assessment-screening', 'ac000000-0000-4000-8000-000000000002', 'assessment-screen-rubric',
  '[{"criterionId":"assessment-application","score":null}]', 'Screening draft evidence', '');
insert into rush.screening_reviews (id, assignment_id, reviewer_id, recommendation, evidence, score)
values ('assessment-screen-v1', 'assessment-screened', 'ac000000-0000-4000-8000-000000000001', 'ADVANCE', 'Synthetic written evaluation evidence.', 75);
insert into rush.screening_ratings (review_id, criterion_id, score, note)
values ('assessment-screen-v1', 'assessment-application', 4, 'Synthetic screening note');

select extensions.ok(not has_table_privilege('authenticated', 'rush.assessments', 'SELECT'), 'canonical assessments cannot be read directly by applicants or reviewers');
select extensions.ok(not has_table_privilege('authenticated', 'rush.legacy_assessment_rows', 'SELECT'), 'the source projection is private');
select extensions.ok(not has_function_privilege('authenticated', 'rush.merge_interview_ratings(text,jsonb,boolean)', 'EXECUTE'), 'only guarded commands can merge interview ratings');
select extensions.is((select count(*) from rush.assessments where cycle_id = 'assessment-fixture'), 5::bigint, 'all four source kinds and old versions are represented');
select extensions.is(
  (select count(*) from (
    (select * from rush.assessments where cycle_id = 'assessment-fixture'
     except all select * from rush.legacy_assessment_rows where cycle_id = 'assessment-fixture')
    union all
    (select * from rush.legacy_assessment_rows where cycle_id = 'assessment-fixture'
     except all select * from rush.assessments where cycle_id = 'assessment-fixture')
  ) differences),
  0::bigint, 'canonical rows match the legacy projection field for field'
);
select extensions.is((select confirmed_result->>'kind' from rush.assessments where source = 'evaluation_draft' and source_id = 'assessment-writing'), 'saved', 'draft replay receipts survive');
select extensions.ok((select relkind = 'v' from pg_class where oid = 'rush.evaluation_drafts'::regclass), 'interview drafts have a compatibility view');
select extensions.is((select ratings #>> '{0,score}' from rush.assessments where source = 'evaluation_draft' and source_id = 'assessment-writing'), '', 'unscored draft input is preserved');
select extensions.is((select supersedes_id from rush.assessments where source = 'evaluation' and source_id = 'assessment-interview-v2'), 'assessment-interview-v1', 'an amended evaluation keeps its history');
select extensions.is((select recommendation from rush.assessments where source = 'screening_review' and source_id = 'assessment-screen-v1'), 'ADVANCE', 'screening recommendations survive along with the numeric results');
select extensions.throws_ok(
  $$update rush.screening_ratings set score = 5, note = null where review_id = 'assessment-screen-v1'$$,
  '23514', 'screening ratings of 1 or 5 require a note', 'compatibility rating writes still enforce required extreme score notes'
);
select extensions.throws_ok(
  $$delete from rush.rubric_criteria where id = 'assessment-application'$$,
  '23503', 'criterion is referenced by a screening rating', 'rated criteria cannot be removed'
);
update rush.screening_ratings set score = 5 where review_id = 'assessment-screen-v1';
select extensions.is(
  (select ratings #>> '{0,score}' from rush.assessments where source = 'screening_review' and source_id = 'assessment-screen-v1'),
  '5', 'compatibility writes store the rating in the assessment'
);
select extensions.is((select weighted from rush.evaluation_observation_quality('assessment-interview-v2')), 32::numeric, 'round quality reads the canonical observation');

select extensions.ok(not has_table_privilege('authenticated', 'rush.stage_enrollments', 'SELECT'), 'cohort records are private to guarded readers');
select extensions.is(
  (select screening_batch_id from rush.stage_enrollments where source_id = 'assessment-packet'),
  'assessment-batch', 'screening enrollment belongs to its batch'
);
select extensions.is(
  (select required_evaluators from rush.stage_enrollments where source_id = 'assessment-packet'),
  3, 'screening enrollment carries the batch review requirement'
);
select extensions.is(
  (select count(*) from rush.stage_enrollments where round_id = 'assessment-interview'),
  0::bigint, 'review assignments alone do not create stage enrollment'
);
insert into rush.round_participations (round_id, application_id, rubric_id, required_evaluators, assignment_policy, advanced_by)
values ('assessment-interview', 'assessment-applicant', 'assessment-interview-rubric', 2, '{}', 'ac000000-0000-4000-8000-000000000001');
select extensions.is(
  (select required_evaluators from rush.stage_enrollments where round_id = 'assessment-interview' and application_id = 'assessment-applicant'),
  2, 'explicit round enrollment retains its review requirement'
);

update rush.criterion_ratings set score = 3 where evaluation_id = 'assessment-interview-v2';
select extensions.is((select weighted from rush.evaluation_observation_quality('assessment-interview-v2')), 24::numeric, 'compatibility writes update round quality within the same transaction');
select extensions.is((select ratings #>> '{0,id}' from rush.assessments where source_id = 'assessment-interview-v2'), 'assessment-observation-rating', 'criterion update preserves its original ID');
select extensions.throws_ok(
  $$insert into rush.criterion_ratings (id, evaluation_id, criterion_id, score) values
    ('assessment-observation-rating', 'assessment-interview-v1', 'assessment-observation', 3)$$,
  '23505', 'duplicate key value violates unique constraint "interview_rating_keys_pkey"', 'rating IDs stay unique across assessment versions'
);
select extensions.throws_ok(
  $$delete from rush.rubric_criteria where id = 'assessment-observation'$$,
  '23503', null, 'rated interview criteria cannot be removed'
);
update rush.screening_assignments set status = 'LOCKED' where id = 'assessment-screened';
select extensions.is((select status::text from rush.assessments where source = 'screening_review' and source_id = 'assessment-screen-v1'), 'LOCKED', 'closing screening updates the canonical review state');
delete from rush.screening_review_drafts where assignment_id = 'assessment-screening';
select extensions.is((select count(*) from rush.assessments where source = 'screening_draft' and source_id = 'assessment-screening'), 0::bigint, 'removing a legacy draft removes its canonical copy');
update rush.evaluations set status = 'VOID', voided_at = now() where id = 'assessment-interview-v2';
select extensions.ok((select voided_at is not null and status = 'VOID' from rush.assessments where source = 'evaluation' and source_id = 'assessment-interview-v2'), 'voided evidence stays auditable in its original version');
delete from rush.evaluation_assignments where id = 'assessment-writing';
select extensions.is((select count(*) from rush.assessments where source = 'evaluation_draft' and source_id = 'assessment-writing'), 0::bigint, 'deleting an assignment removes its draft');
delete from rush.applications where id = 'assessment-applicant';
select extensions.is((select count(*) from rush.assessments where cycle_id = 'assessment-fixture'), 0::bigint, 'removing an application clears its assessment records');

select extensions.finish();
rollback;
