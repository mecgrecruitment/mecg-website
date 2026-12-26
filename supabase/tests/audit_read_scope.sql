-- Who may read what: closed-cycle committee seats, conflicts, drafts, deactivated
-- evaluators and unreleased outcomes. All rows are synthetic.
begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(21);

-- 01 owner, 02 member, 03 committee, 04 applicant, 05 draft applicant,
-- 06 deactivated grader, 07 withdrawn applicant
insert into auth.users(id, email, raw_user_meta_data)
select ('a1000000-0000-4000-8000-00000000000' || n)::uuid, 'rs-' || n || '@example.invalid', jsonb_build_object('display_name', 'Read scope ' || n)
from generate_series(1, 7) n;

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status, created_at) values
  ('rs-old', 'Old cycle', 'CLOSED', now() - interval '1 year'), ('rs-live', 'Live cycle', 'IN_PROCESS', now() + interval '1 second');
insert into rush.memberships(user_id, cycle_id, role, active) values
  ('a1000000-0000-4000-8000-000000000001', 'rs-live', 'OWNER', true),
  ('a1000000-0000-4000-8000-000000000001', 'rs-old', 'OWNER', true),
  ('a1000000-0000-4000-8000-000000000002', 'rs-live', 'MEMBER', true),
  ('a1000000-0000-4000-8000-000000000003', 'rs-old', 'RECRUITMENT_COMMITTEE', true),
  ('a1000000-0000-4000-8000-000000000003', 'rs-live', 'RECRUITMENT_COMMITTEE', true),
  ('a1000000-0000-4000-8000-000000000006', 'rs-live', 'MEMBER', false);

insert into rush.pnms(id, name, contact, normalized_contact, auth_user_id) values
  ('rs-p1', 'Synthetic Alpha', 'rs-4@example.invalid', 'rs-4@example.invalid', 'a1000000-0000-4000-8000-000000000004'),
  ('rs-p2', 'Synthetic Draft', 'rs-5@example.invalid', 'rs-5@example.invalid', 'a1000000-0000-4000-8000-000000000005'),
  ('rs-p3', 'Synthetic Withdrawn', 'rs-7@example.invalid', 'rs-7@example.invalid', 'a1000000-0000-4000-8000-000000000007');
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at, headshot_storage_path) values
  ('rs-old-a1', 'rs-p1', 'rs-old', 'REJECTED', now(), null),
  ('rs-a1', 'rs-p1', 'rs-live', 'REJECTED', now(), 'a1000000-0000-4000-8000-000000000004/rs-live/a1000000-0000-4000-8000-0000000000aa.webp'),
  ('rs-a2', 'rs-p2', 'rs-live', 'DRAFT', null, null),
  ('rs-a3', 'rs-p3', 'rs-live', 'WITHDRAWN', now(), null);

insert into rush.events(id, cycle_id, name, starts_at, checkin_opens_at, checkin_closes_at, checkin_token_digest) values
  ('rs-old-e', 'rs-old', 'Old event', now(), now(), now() + interval '1 hour', 'rs-old-token'),
  ('rs-e', 'rs-live', 'Live event', now(), now(), now() + interval '1 hour', 'rs-token');
insert into rush.referrals(cycle_id, referrer_id, name, email, normalized_email, reason) values
  ('rs-old', 'a1000000-0000-4000-8000-000000000001', 'Old Referral', 'old@example.invalid', 'old@example.invalid', 'synthetic'),
  ('rs-live', 'a1000000-0000-4000-8000-000000000001', 'Live Referral', 'live@example.invalid', 'live@example.invalid', 'synthetic');
insert into rush.event_impressions(event_id, application_id, member_id, note) values
  ('rs-e', 'rs-a1', 'a1000000-0000-4000-8000-000000000002', 'synthetic note');
insert into rush.case_groups(id, cycle_id, name, prompt) values
  ('rs-old-g', 'rs-old', 'Old Team', 'old prompt'), ('rs-g', 'rs-live', 'Team A', 'synthetic prompt');
insert into rush.case_group_members(group_id, application_id) values ('rs-old-g', 'rs-old-a1');

insert into rush.rounds(id, cycle_id, kind, name, status, weight) values
  ('rs-sd', 'rs-live', 'SPEED_DATING', 'Speed Dating', 'ACTIVE', 30),
  ('rs-gc', 'rs-live', 'GROUP_CASE', 'Group Case', 'ACTIVE', 40);
insert into rush.rubrics(id, round_id, version) values ('rs-sd-r', 'rs-sd', 1), ('rs-gc-r', 'rs-gc', 1);
insert into rush.round_participations(round_id, application_id, rubric_id, required_evaluators, assignment_policy, advanced_by) values
  ('rs-sd', 'rs-a1', 'rs-sd-r', 1, '{}', 'a1000000-0000-4000-8000-000000000001'),
  ('rs-gc', 'rs-a1', 'rs-gc-r', 2, '{}', 'a1000000-0000-4000-8000-000000000001');
insert into rush.evaluation_assignments(id, round_id, application_id, evaluator_id, status) values
  ('rs-as-sd', 'rs-sd', 'rs-a1', 'a1000000-0000-4000-8000-000000000006', 'ASSIGNED'),
  ('rs-as-gc', 'rs-gc', 'rs-a1', 'a1000000-0000-4000-8000-000000000002', 'RECUSED');
insert into rush.conflict_declarations(application_id, declarer_id, reason) values
  ('rs-a1', 'a1000000-0000-4000-8000-000000000001', 'synthetic');

-- Outsiders to the fixture's role: sign in as fixture user n.
create function pg_temp.act(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('iss', 'http://127.0.0.1:54321/auth/v1',
    'sub', 'a1000000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true),
    set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-00000000000' || n, true)
$$;
grant execute on function pg_temp.act(int) to authenticated;

set local role authenticated;
select pg_temp.act(3);
select extensions.is((select string_agg(cycle_id, ',' order by cycle_id) from rush.referrals where cycle_id like 'rs-%'), 'rs-live',
  'a committee seat reads referrals of the open cycle only');
select extensions.is((select string_agg(id, ',' order by id) from rush.events where id like 'rs-%'), 'rs-e',
  'a committee seat reads events of the open cycle only');

select pg_temp.act(1);
select extensions.is((select count(*) from rush.referrals where cycle_id like 'rs-%'), 2::bigint, 'the owner still reads both cycles');
select extensions.is((select count(*) from rush.event_impressions where application_id = 'rs-a1'), 0::bigint,
  'a conflicted owner reads no event notes about the applicant');
select extensions.is(rush.speed_dating_results('rs-sd') #>> '{summary,applicants}', '0',
  'a conflicted owner gets no Speed Dating row for the applicant');
select extensions.ok(not exists(
    select 1 from jsonb_array_elements(rush.export_group_case_backup('rs-live', 'rs-gc') -> 'rows') r where r ->> 'status' = 'RECUSED'),
  'the Group Case backup has no scoring row for a recused judge');
select extensions.ok(exists(
    select 1 from jsonb_array_elements(rush.export_group_case_backup('rs-live', 'rs-gc') -> 'rows') r where r ->> 'applicationId' = 'rs-a1'),
  'the applicant stays on the backup sheet');

select pg_temp.act(2);
select extensions.is((select count(*) from rush.event_impressions where application_id = 'rs-a1'), 1::bigint,
  'a member still reads their own note');
select extensions.is((select string_agg(id, ',' order by id) from rush.member_applicants('rs-live')), 'rs-a1',
  'members are not given names of drafts or withdrawals');

select pg_temp.act(5);
select extensions.is((select count(*) from rush.case_groups where cycle_id = 'rs-live'), 0::bigint,
  'an applicant cannot read case teams or prompts from the table');

select pg_temp.act(4);
select extensions.is(rush.applicant_schedule() -> 'group', 'null'::jsonb, 'last cycle''s case group is not shown');
select extensions.is(rush.my_application_submission_status() ->> 'status', 'FINAL_REVIEW',
  'an unreleased rejection reads as final review');
set local role postgres;
insert into rush.decisions(cycle_id, application_id, outcome, reason, created_by_id, status, released_at)
values ('rs-live', 'rs-a1', 'REJECT', 'synthetic', 'a1000000-0000-4000-8000-000000000001', 'RELEASED', now());
set local role authenticated;
select extensions.is(rush.my_application_submission_status() ->> 'status', 'REJECTED', 'a released rejection reads as rejected');
set local role postgres;
delete from rush.decisions where application_id = 'rs-a1';
set local role authenticated;

-- The deactivated grader keeps the assignment row and nothing else.
select pg_temp.act(6);
select extensions.throws_ok($$select rush.authorize_headshot_access('rs-a1')$$, '42501', 'forbidden',
  'a deactivated member cannot open an assigned applicant''s photo');
select extensions.is((select count(*) from rush.applications where id = 'rs-a1'), 0::bigint,
  'a deactivated member cannot read the assigned application');
select extensions.is((select count(*) from rush.pnms where id = 'rs-p1'), 0::bigint,
  'a deactivated member cannot read the assigned applicant');
set local role postgres;
update rush.memberships set active = true where user_id = 'a1000000-0000-4000-8000-000000000006';
set local role authenticated;
select extensions.lives_ok($$select rush.authorize_headshot_access('rs-a1')$$, 'an active evaluator still opens the photo');
select extensions.is((select count(*) from rush.applications where id = 'rs-a1'), 1::bigint,
  'an active evaluator still reads the application');

-- A grader conflicted with the applicant is left out of the results.
set local role postgres;
delete from rush.conflict_declarations where application_id = 'rs-a1';
insert into rush.round_calibration_acknowledgements(round_id, rubric_id, evaluator_id)
values ('rs-sd', 'rs-sd-r', 'a1000000-0000-4000-8000-000000000006');
insert into rush.evaluations(id, assignment_id, evaluator_id, rubric_id, status, version, submitted_at)
values ('rs-ev', 'rs-as-sd', 'a1000000-0000-4000-8000-000000000006', 'rs-sd-r', 'SUBMITTED', 1, now());
insert into rush.rubric_criteria(id, rubric_id, key, name, weight, position) values ('rs-c', 'rs-sd-r', 'overall', 'Overall', 100, 1);
insert into rush.criterion_ratings(evaluation_id, criterion_id, score) values ('rs-ev', 'rs-c', 5);
set local role authenticated;
select pg_temp.act(1);
select extensions.is(rush.speed_dating_results('rs-sd') #>> '{summary,scores}', '1', 'an unconflicted score is counted');
set local role postgres;
insert into rush.conflict_declarations(application_id, declarer_id, reason) values
  ('rs-a1', 'a1000000-0000-4000-8000-000000000006', 'synthetic');
set local role authenticated;
select extensions.is(rush.speed_dating_results('rs-sd') #>> '{summary,scores}', '0', 'a conflicted grader''s score is not counted');

select pg_temp.act(3);
select extensions.lives_ok($$select rush.create_buddy_slot('rs-live', now() + interval '1 day', now() + interval '1 day 1 hour')$$,
  'a recruitment committee member can offer a buddy slot');

select * from extensions.finish();
rollback;
