-- Synthetic assessment history in the preceding release schema.
begin;

insert into auth.users (id, email, raw_user_meta_data)
select ('bc000000-0000-4000-8000-00000000000' || i)::uuid,
       'synthetic-cutover-' || i || '@example.invalid',
       jsonb_build_object('display_name', 'Synthetic assessment reviewer ' || i)
from generate_series(1, 5) as i;

insert into rush.auth_identities (issuer, subject, app_user_id)
select 'https://synthetic-assessment-upgrade.example.invalid', id::text, id
from rush.profiles where id::text like 'bc000000-0000-4000-8000-00000000000%';

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles (id, name, status)
values ('synthetic-assessment-upgrade', 'Synthetic assessment upgrade', 'IN_PROCESS');
insert into rush.memberships (user_id, cycle_id, role)
select id, 'synthetic-assessment-upgrade',
       (case right(id::text, 1) when '1' then 'OWNER' when '2' then 'MEMBER' else 'RECRUITMENT_COMMITTEE' end)::rush.member_role
from rush.profiles where id::text like 'bc000000-0000-4000-8000-00000000000%';

insert into rush.pnms (id, name, contact, normalized_contact)
values ('cutover-person', 'Synthetic applicant', 'synthetic-cutover-applicant@example.invalid', 'synthetic-cutover-applicant@example.invalid');
insert into rush.applications (id, pnm_id, cycle_id, status)
values ('cutover-applicant', 'cutover-person', 'synthetic-assessment-upgrade', 'SUBMITTED');

insert into rush.rounds (id, cycle_id, kind, name, status, weight) values
  ('cutover-interview', 'synthetic-assessment-upgrade', 'REHEARSAL_INTERVIEW', 'Synthetic interview', 'ACTIVE', 100),
  ('cutover-screening', 'synthetic-assessment-upgrade', 'APPLICATION_SCREEN', 'Synthetic screening', 'ACTIVE', 0);
insert into rush.rubrics (id, round_id, version, minimum_observed_criteria) values
  ('cutover-interview-rubric', 'cutover-interview', 1, 1),
  ('cutover-screening-rubric', 'cutover-screening', 1, 1);
insert into rush.rubric_criteria (id, rubric_id, key, name, weight, required, position) values
  ('cutover-observation', 'cutover-interview-rubric', 'observation', 'Observation', 80, true, 1),
  ('cutover-context', 'cutover-interview-rubric', 'context', 'Other context', 20, false, 2),
  ('cutover-written', 'cutover-screening-rubric', 'written', 'Written response', 100, true, 1);

insert into rush.evaluation_assignments (id, round_id, application_id, evaluator_id) values
  ('cutover-interview-history', 'cutover-interview', 'cutover-applicant', 'bc000000-0000-4000-8000-000000000001'),
  ('cutover-interview-draft', 'cutover-interview', 'cutover-applicant', 'bc000000-0000-4000-8000-000000000002');
insert into rush.round_calibration_acknowledgements (round_id, rubric_id, evaluator_id) values
  ('cutover-interview', 'cutover-interview-rubric', 'bc000000-0000-4000-8000-000000000001'),
  ('cutover-interview', 'cutover-interview-rubric', 'bc000000-0000-4000-8000-000000000002');

-- Existing history belongs to the same assignment. Only v2 counts toward close.
insert into rush.evaluations (id, assignment_id, evaluator_id, rubric_id, version, status, evidence, supersedes_id, submitted_at, voided_at)
values
  ('cutover-interview-v1', 'cutover-interview-history', 'bc000000-0000-4000-8000-000000000001',
   'cutover-interview-rubric', 1, 'SUPERSEDED', 'Original observation', null, now(), null),
  ('cutover-interview-v2', 'cutover-interview-history', 'bc000000-0000-4000-8000-000000000001',
   'cutover-interview-rubric', 2, 'SUBMITTED', 'Corrected observation', 'cutover-interview-v1', now(), null),
  ('cutover-interview-v3', 'cutover-interview-history', 'bc000000-0000-4000-8000-000000000001',
   'cutover-interview-rubric', 3, 'VOID', 'Voided observation', 'cutover-interview-v2', now(), now());
insert into rush.criterion_ratings (id, evaluation_id, criterion_id, score, note) values
  ('cutover-original-rating', 'cutover-interview-v1', 'cutover-context', null, 'Not observed in the original review'),
  ('cutover-corrected-rating', 'cutover-interview-v2', 'cutover-observation', 4, 'Corrected rating'),
  ('cutover-unobserved-rating', 'cutover-interview-v2', 'cutover-context', null, 'Not observed in the corrected review'),
  ('cutover-voided-rating', 'cutover-interview-v3', 'cutover-observation', 3, 'Voided rating');
update rush.evaluation_assignments set status = 'SUBMITTED' where id = 'cutover-interview-history';

insert into rush.screening_batches (id, cycle_id, rubric_id, status, created_by)
values ('cutover-batch', 'synthetic-assessment-upgrade', 'cutover-screening-rubric', 'PUBLISHED', 'bc000000-0000-4000-8000-000000000001');
insert into rush.screening_packets (id, batch_id, application_id, candidate_code, content, content_hash)
values ('cutover-packet', 'cutover-batch', 'cutover-applicant', 'SYN-CUTOVER', '{"responses":[]}', 'synthetic-cutover');
insert into rush.screening_reviewers (batch_id, reviewer_id, capacity)
select 'cutover-batch', id, 1 from rush.profiles
where right(id::text, 1) in ('3', '4', '5') and id::text like 'bc000000-0000-4000-8000-00000000000%';
insert into rush.screening_assignments (id, packet_id, reviewer_id)
select 'cutover-screening-' || right(reviewer_id::text, 1), 'cutover-packet', reviewer_id
from rush.screening_reviewers where batch_id = 'cutover-batch';

commit;
