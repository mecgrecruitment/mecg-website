-- Conflicted votes, team forming, drafts on assignments and the anonymity of the
-- vote audit row. All rows are synthetic.
begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(12);

-- 01 owner, 02 and 03 members
insert into auth.users(id, email, raw_user_meta_data)
select ('a2000000-0000-4000-8000-00000000000' || n)::uuid, 'bs-' || n || '@example.invalid', jsonb_build_object('display_name', 'Ballot ' || n)
from generate_series(1, 3) n;

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values ('bs-live', 'Live cycle', 'IN_PROCESS');
insert into rush.memberships(user_id, cycle_id, role) values
  ('a2000000-0000-4000-8000-000000000001', 'bs-live', 'OWNER'),
  ('a2000000-0000-4000-8000-000000000002', 'bs-live', 'MEMBER'),
  ('a2000000-0000-4000-8000-000000000003', 'bs-live', 'MEMBER');
insert into rush.pnms(id, name, contact, normalized_contact) values ('bs-p1', 'Synthetic Alpha', 'bs-a@example.invalid', 'bs-a@example.invalid');
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at) values ('bs-a1', 'bs-p1', 'bs-live', 'GROUP_CASE', now());
insert into rush.rounds(id, cycle_id, kind, name, status, weight) values ('bs-gc', 'bs-live', 'GROUP_CASE', 'Group Case', 'PUBLISHED', 40);
insert into rush.rubrics(id, round_id, version) values ('bs-r', 'bs-gc', 1);
insert into rush.round_participations(round_id, application_id, rubric_id, required_evaluators, assignment_policy, advanced_by) values
  ('bs-gc', 'bs-a1', 'bs-r', 2, '{}', 'a2000000-0000-4000-8000-000000000001');

create function pg_temp.act(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('iss', 'http://127.0.0.1:54321/auth/v1',
    'sub', 'a2000000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true),
    set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-00000000000' || n, true)
$$;
grant execute on function pg_temp.act(int) to authenticated;

set local role authenticated;
select pg_temp.act(1);
select rush.form_case_groups('bs-live', 2);
select extensions.ok(exists(
    select 1 from pg_locks l, (select pg_catalog.hashtextextended('bs-live:CASE_GROUPS', 0) as k) x
    where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.objsubid = 1
      and l.classid::bigint = ((x.k >> 32) & 4294967295) and l.objid::bigint = (x.k & 4294967295)),
  'forming teams holds a per-cycle lock until commit');

select rush.open_hash_stage('bs-live', 'GROUP_CASE', 2);
select rush.open_hash_ballot('bs-live', 'bs-a1', 'GROUP_CASE');
select pg_temp.act(2);
select rush.cast_hash_vote('bs-a1', 'YES', '');
set local role postgres;

-- The vote audit row names neither the voter nor the applicant.
select extensions.is(
  (select count(*) from rush.audit_events where action = 'HASH_VOTE_CAST' and cycle_id = 'bs-live'),
  1::bigint, 'a vote leaves one audit row');
select extensions.ok(
  (select actor_id is null
      and resource_id is distinct from 'bs-a1'
      and position('bs-a1' in to_jsonb(a)::text) = 0
      and position('a2000000-0000-4000-8000-000000000002' in to_jsonb(a)::text) = 0
    from rush.audit_events a where action = 'HASH_VOTE_CAST' and cycle_id = 'bs-live'),
  'the vote audit row carries no voter and no applicant');

set local role authenticated;
select rush.declare_conflict('bs-a1', 'synthetic conflict after voting');
select pg_temp.act(3);
select rush.cast_hash_vote('bs-a1', 'NO', '');
select pg_temp.act(1);
select extensions.is((select total_votes from rush.hash_tally('bs-live') where application_id = 'bs-a1'), 1,
  'a conflicted vote is not counted in the running total');
select extensions.throws_ok($$select rush.seal_hash_ballot('bs-live', 'bs-a1', 'GROUP_CASE')$$, '55000', 'not enough votes yet',
  'a conflicted vote does not fill the quorum');
select rush.cast_hash_vote('bs-a1', 'NO', '');
select rush.seal_hash_ballot('bs-live', 'bs-a1', 'GROUP_CASE');
select extensions.is(
  (select concat_ws('/', r ->> 'yes', r ->> 'no', r ->> 'total', r ->> 'outcome')
    from rush.reveal_hash_ballot('bs-live', 'bs-a1', 'GROUP_CASE') r),
  '0/2/2/REJECT', 'the sealed result ignores the conflicted YES');
set local role postgres;
select extensions.is((select count(*) from rush.hash_votes where application_id = 'bs-a1'), 3::bigint, 'the vote itself is kept');

-- Drafts are evidence.
insert into rush.evaluation_assignments(id, round_id, application_id, evaluator_id) values
  ('bs-as', 'bs-gc', 'bs-a1', 'a2000000-0000-4000-8000-000000000003'),
  ('bs-as2', 'bs-gc', 'bs-a1', 'a2000000-0000-4000-8000-000000000001');
insert into rush.evaluation_drafts(assignment_id, evaluator_id, rubric_id, ratings) values
  ('bs-as', 'a2000000-0000-4000-8000-000000000003', 'bs-r', '[]');
set local role authenticated;
select extensions.throws_ok($$select rush.unassign_evaluator('bs-as')$$, '55000', 'assignment has evidence',
  'an assignment with a saved draft cannot be removed');
select extensions.throws_ok($$select rush.reassign_evaluator('bs-as', 'a2000000-0000-4000-8000-000000000002')$$, '55000', 'assignment has evidence',
  'an assignment with a saved draft cannot be reassigned');
set local role postgres;
select extensions.is((select count(*) from rush.evaluation_drafts where assignment_id = 'bs-as'), 1::bigint, 'the draft survives');
select extensions.lives_ok($$select rush.unassign_evaluator('bs-as2')$$, 'an assignment with no work can still be removed');
select extensions.ok(
  has_function_privilege('authenticated', 'rush.hash_tally(text)', 'EXECUTE') and not has_function_privilege('anon', 'rush.hash_tally(text)', 'EXECUTE'),
  'redefined ballot functions keep their grants');

select * from extensions.finish();
rollback;
