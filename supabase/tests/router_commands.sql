begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(251);

-- Router commands (clean-slate step 8b). Every action of the retired
-- /api/admin/rush router is a cmd_* function. For each command this checks, in order:
--   * the role that holds the capability succeeds, and repeating the command id returns
--     the same result with exactly one event;
--   * a role without the capability gets 42501;
--   * where the command names a resource, a client cycle id that points at another cycle
--     than the resource's own is refused with 42501 even though the actor holds the
--     capability in BOTH cycles (the old router trusted that id).
-- Actors: 1 Owner (A and B), 2 Board (A and B), 3 Panel (A), 4 and 7 Members (A),
-- 5 Recruitment Committee (A), 6 signed in with no membership, 8 a profile to grant.
-- Cycle A (rc-a) is live; cycle B (rc-b) is closed.

insert into auth.users(id, email, raw_user_meta_data)
select ('e0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'rc-' || n || '@example.invalid',
       jsonb_build_object('display_name', 'Router fixture ' || n)
from generate_series(1, 8) n;
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'e0000000-%'
on conflict (issuer, subject) do nothing;

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values
  ('rc-a', 'Router cycle A', 'IN_PROCESS'),
  ('rc-b', 'Router cycle B', 'CLOSED');
insert into rush.memberships(user_id, cycle_id, role, active) values
  ('e0000000-0000-4000-8000-000000000001', 'rc-a', 'OWNER', true),
  ('e0000000-0000-4000-8000-000000000001', 'rc-b', 'OWNER', true),
  ('e0000000-0000-4000-8000-000000000002', 'rc-a', 'BOARD', true),
  ('e0000000-0000-4000-8000-000000000002', 'rc-b', 'BOARD', true),
  ('e0000000-0000-4000-8000-000000000003', 'rc-a', 'PANEL', true),
  ('e0000000-0000-4000-8000-000000000004', 'rc-a', 'MEMBER', true),
  ('e0000000-0000-4000-8000-000000000007', 'rc-a', 'MEMBER', true),
  ('e0000000-0000-4000-8000-000000000005', 'rc-a', 'RECRUITMENT_COMMITTEE', true);

insert into rush.pnms(id, name, contact, normalized_contact, uniqname)
select 'rc-p-' || k, 'Router applicant ' || k, 'rc' || k || '@umich.edu', 'rc' || k || '@umich.edu', 'rc' || k
from unnest(array['status', 'sd', 'asg', 'h1', 'grp', 'bapp']) k;
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at) values
  ('rc-app-status', 'rc-p-status', 'rc-a', 'SUBMITTED', now()),
  ('rc-app-sd', 'rc-p-sd', 'rc-a', 'SUBMITTED', now()),
  ('rc-app-asg', 'rc-p-asg', 'rc-a', 'SUBMITTED', now()),
  ('rc-app-h1', 'rc-p-h1', 'rc-a', 'GROUP_CASE', now()),
  ('rc-app-grp', 'rc-p-grp', 'rc-a', 'GROUP_CASE', now()),
  ('rc-app-b', 'rc-p-bapp', 'rc-b', 'SUBMITTED', now());
insert into rush.rounds(id, cycle_id, kind, name, status, weight) values
  ('rc-r-asg', 'rc-a', 'K_ASG', 'Assignment round', 'DRAFT', 10),
  ('rc-r-rub', 'rc-a', 'K_RUB', 'Rubric round', 'DRAFT', 10),
  ('rc-r-sd', 'rc-a', 'SPEED_DATING', 'Speed Dating', 'PUBLISHED', 10),
  ('rc-r-gc', 'rc-a', 'GROUP_CASE', 'Group Case', 'PUBLISHED', 10);
insert into rush.rubrics(id, round_id, version) values ('rc-rub-sd', 'rc-r-sd', 1), ('rc-rub-gc', 'rc-r-gc', 1);
insert into rush.rubric_criteria(rubric_id, key, name, weight, position) values
  ('rc-rub-sd', 'fit', 'Fit', 100, 0), ('rc-rub-gc', 'fit', 'Fit', 100, 0);
insert into rush.round_participations(round_id, application_id, rubric_id, required_evaluators, assignment_policy, advanced_by)
values ('rc-r-gc', 'rc-app-grp', 'rc-rub-gc', 2, '{"version":1,"strategy":"self_service"}'::jsonb, 'e0000000-0000-4000-8000-000000000002');
insert into rush.events(id, cycle_id, name, starts_at, ends_at, checkin_opens_at, checkin_closes_at, checkin_token_digest)
values ('rc-ev', 'rc-a', 'Router event', now() + interval '1 day', now() + interval '2 days', now(), now() + interval '2 days', 'digest');

create temp table outcomes(id serial primary key, label text not null, expect text not null, got text, cid uuid);
grant all on outcomes to public;
grant usage on sequence outcomes_id_seq to public;
create temp sequence cidseq;
grant usage on sequence cidseq to public;

create function pg_temp.act(n integer) returns void language plpgsql as $$
begin
  if n = 0 then
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  else
    perform set_config('request.jwt.claim.sub', 'e0000000-0000-4000-8000-' || lpad(n::text, 12, '0'), true);
    perform set_config('request.jwt.claims', json_build_object('iss', 'http://127.0.0.1:54321/auth/v1',
      'sub', 'e0000000-0000-4000-8000-' || lpad(n::text, 12, '0'), 'role', 'authenticated')::text, true);
  end if;
end $$;
create function pg_temp.uid(n integer) returns text language sql immutable as
  $$ select 'e0000000-0000-4000-8000-' || lpad(n::text, 12, '0') $$;
create function pg_temp.newcid() returns uuid language sql as
  $$ select ('f2000000-0000-4000-8000-' || lpad(nextval('cidseq')::text, 12, '0'))::uuid $$;
create function pg_temp.sql_of(tpl text, cid uuid) returns text language sql as
  $$ select replace(tpl, '$C', quote_literal(cid::text) || '::uuid') $$;

-- Runs a statement; 'ok' or its SQLSTATE.
create function pg_temp.try(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

-- The command succeeds, and the same command id repeated returns the same result.
create function pg_temp.ok(label text, actor integer, tpl text) returns void language plpgsql as $$
declare c uuid := pg_temp.newcid(); a jsonb; b jsonb; got text;
begin
  perform pg_temp.act(actor);
  begin
    execute pg_temp.sql_of(tpl, c) into a;
    execute pg_temp.sql_of(tpl, c) into b;
    got := case when a is not distinct from b and a is not null then 'ok' else 'diff' end;
  exception when others then
    got := sqlstate || ' ' || sqlerrm;
  end;
  insert into outcomes(label, expect, got, cid) values (label, 'ok', got, c);
end $$;
-- The command is refused with the given SQLSTATE.
create function pg_temp.refused(label text, actor integer, tpl text, expect text default '42501') returns void language plpgsql as $$
declare c uuid := pg_temp.newcid();
begin
  perform pg_temp.act(actor);
  insert into outcomes(label, expect, got, cid) values (label, expect, pg_temp.try(pg_temp.sql_of('select ' || tpl, c)), c);
end $$;
-- ok() takes a bare call too.
create function pg_temp.okc(label text, actor integer, call text) returns void language sql as
  $$ select pg_temp.ok(label, actor, 'select ' || call) $$;

set local role authenticated;

-- ---------------------------------------------------------------- membership
select pg_temp.okc('membership.grant: the Owner grants a role', 1,
  format('rush.cmd_membership_grant($C, ''rc-a'', %L, ''MEMBER'')', pg_temp.uid(8)));
select pg_temp.refused('membership.grant: a Board member cannot', 2,
  format('rush.cmd_membership_grant($C, ''rc-a'', %L, ''MEMBER'')', pg_temp.uid(8)));
select pg_temp.refused('membership.grant: a plain member cannot', 4,
  format('rush.cmd_membership_grant($C, ''rc-a'', %L, ''MEMBER'')', pg_temp.uid(8)));
select pg_temp.okc('membership.set_role: the Owner changes a role', 1,
  format('rush.cmd_membership_set_role($C, ''rc-a'', %L, ''PANEL'')', pg_temp.uid(8)));
select pg_temp.refused('membership.set_role: a Board member cannot', 2,
  format('rush.cmd_membership_set_role($C, ''rc-a'', %L, ''PANEL'')', pg_temp.uid(8)));
select pg_temp.okc('membership.deactivate: the Owner removes access', 1,
  format('rush.cmd_membership_deactivate($C, ''rc-a'', %L, ''Left the club'')', pg_temp.uid(8)));
select pg_temp.refused('membership.deactivate: a Board member cannot', 2,
  format('rush.cmd_membership_deactivate($C, ''rc-a'', %L, ''Left the club'')', pg_temp.uid(8)));
select pg_temp.okc('membership.restore: the Owner restores access', 1,
  format('rush.cmd_membership_restore($C, ''rc-a'', %L)', pg_temp.uid(8)));
select pg_temp.refused('membership.restore: a Board member cannot', 2,
  format('rush.cmd_membership_restore($C, ''rc-a'', %L)', pg_temp.uid(8)));

reset role;
update rush.memberships
set is_tech_chair = true
where cycle_id = 'rc-a' and user_id = pg_temp.uid(2)::uuid and role = 'BOARD';
set local role authenticated;
select pg_temp.okc('membership.set_role: the Owner can reapply Board access', 1,
  format('rush.cmd_membership_set_role($C, ''rc-a'', %L, ''BOARD'')', pg_temp.uid(2)));
select extensions.ok(
  exists(select 1 from rush.memberships where cycle_id = 'rc-a' and user_id = pg_temp.uid(2)::uuid and role = 'BOARD' and active and is_tech_chair),
  'the Board command and replay preserve an active Tech Chair designation');
select extensions.ok(
  rush.cycle_directory('rc-a') @> jsonb_build_array(jsonb_build_object('id', pg_temp.uid(2), 'roles', jsonb_build_array('TECH_CHAIR'))),
  'the member directory still identifies the Tech Chair');
select extensions.lives_ok(
  format('select rush.set_membership_role(%L, ''rc-a'', ''BOARD'', false)', pg_temp.uid(2)),
  'the explicit designation API still accepts removal');
select extensions.ok(
  exists(select 1 from rush.memberships where cycle_id = 'rc-a' and user_id = pg_temp.uid(2)::uuid and role = 'BOARD' and active and not is_tech_chair),
  'explicit removal keeps the Board membership');

reset role;
update rush.memberships
set active = false, revoked_at = now(), is_tech_chair = true
where cycle_id = 'rc-a' and user_id = pg_temp.uid(2)::uuid and role = 'BOARD';
insert into rush.memberships(user_id, cycle_id, role) values (pg_temp.uid(2)::uuid, 'rc-a', 'MEMBER');
set local role authenticated;
select extensions.lives_ok(
  format('select rush.set_membership_role(%L, ''rc-a'', ''BOARD'')', pg_temp.uid(2)),
  'the legacy API can restore Board access to a former Tech Chair');
select extensions.ok(
  exists(select 1 from rush.memberships where cycle_id = 'rc-a' and user_id = pg_temp.uid(2)::uuid and role = 'BOARD' and active and not is_tech_chair),
  'a plain Board role assignment does not resurrect an inactive designation');

-- ----------------------------------------------------------------- applicants
select pg_temp.okc('applicant.add: the Board adds an applicant', 2, 'rush.cmd_applicant_add($C, ''rc-a'', ''Walk In'', ''walkin@umich.edu'')');
select pg_temp.okc('applicant.add: the committee can too', 5, 'rush.cmd_applicant_add($C, ''rc-a'', ''Second Walk In'', ''walkin2@umich.edu'')');
select pg_temp.refused('applicant.add: a plain member cannot', 4, 'rush.cmd_applicant_add($C, ''rc-a'', ''Nope'', ''nope@umich.edu'')');
select pg_temp.refused('applicant.add: the Panel cannot', 3, 'rush.cmd_applicant_add($C, ''rc-a'', ''Nope'', ''nope@umich.edu'')');

select pg_temp.okc('application.set_status: the Board moves an applicant', 2, 'rush.cmd_application_set_status($C, ''rc-a'', ''rc-app-status'', ''ELIGIBLE'')');
select pg_temp.refused('application.set_status: a plain member cannot', 4, 'rush.cmd_application_set_status($C, ''rc-a'', ''rc-app-status'', ''INVITED'')');
select pg_temp.refused('application.set_status: the committee cannot set an outcome', 5, 'rush.cmd_application_set_status($C, ''rc-a'', ''rc-app-status'', ''REJECTED'')');
select pg_temp.refused('application.set_status: a cycle id from another cycle is refused', 2, 'rush.cmd_application_set_status($C, ''rc-b'', ''rc-app-status'', ''INVITED'')');
select pg_temp.refused('application.set_status: an unknown application is refused', 2, 'rush.cmd_application_set_status($C, ''rc-a'', ''nope'', ''INVITED'')');

select pg_temp.okc('application.advance_speed_dating: the Board advances a cohort', 2, 'rush.cmd_application_advance_speed_dating($C, ''rc-a'', array[''rc-app-sd''])');
select pg_temp.refused('application.advance_speed_dating: the committee cannot', 5, 'rush.cmd_application_advance_speed_dating($C, ''rc-a'', array[''rc-app-sd''])');
select pg_temp.refused('application.advance_speed_dating: another cycle''s applicant is refused', 2, 'rush.cmd_application_advance_speed_dating($C, ''rc-a'', array[''rc-app-b''])');

-- --------------------------------------------------------------- assignments
select pg_temp.okc('assignment.assign: the Board assigns an evaluator', 2,
  format('rush.cmd_assignment_assign($C, ''rc-a'', ''rc-r-asg'', ''rc-app-asg'', %L)', pg_temp.uid(4)));
select pg_temp.refused('assignment.assign: a plain member cannot', 4,
  format('rush.cmd_assignment_assign($C, ''rc-a'', ''rc-r-asg'', ''rc-app-asg'', %L)', pg_temp.uid(7)));
select pg_temp.refused('assignment.assign: a cycle id from another cycle is refused', 2,
  format('rush.cmd_assignment_assign($C, ''rc-b'', ''rc-r-asg'', ''rc-app-asg'', %L)', pg_temp.uid(7)));
select pg_temp.refused('assignment.assign: an applicant from another cycle is refused', 2,
  format('rush.cmd_assignment_assign($C, ''rc-a'', ''rc-r-asg'', ''rc-app-b'', %L)', pg_temp.uid(7)));
reset role;
create temp table asg as select id from rush.evaluation_assignments where round_id = 'rc-r-asg' and application_id = 'rc-app-asg';
grant all on asg to public;
set local role authenticated;
select pg_temp.okc('assignment.reassign: the Board hands it to another evaluator', 2,
  format('rush.cmd_assignment_reassign($C, ''rc-a'', %L, %L)', (select id from asg), pg_temp.uid(7)));
select pg_temp.refused('assignment.reassign: a plain member cannot', 4,
  format('rush.cmd_assignment_reassign($C, ''rc-a'', %L, %L)', (select id from asg), pg_temp.uid(4)));
select pg_temp.refused('assignment.reassign: a cycle id from another cycle is refused', 2,
  format('rush.cmd_assignment_reassign($C, ''rc-b'', %L, %L)', (select id from asg), pg_temp.uid(4)));
select pg_temp.refused('assignment.unassign: a plain member cannot', 4,
  format('rush.cmd_assignment_unassign($C, ''rc-a'', %L)', (select id from asg)));
select pg_temp.refused('assignment.unassign: a cycle id from another cycle is refused', 2,
  format('rush.cmd_assignment_unassign($C, ''rc-b'', %L)', (select id from asg)));
select pg_temp.okc('assignment.unassign: the Board removes an untouched assignment', 2,
  format('rush.cmd_assignment_unassign($C, ''rc-a'', %L)', (select id from asg)));

-- ------------------------------------------------------------ events and slots
select pg_temp.okc('slot.create: the Board adds a slot', 2,
  'rush.cmd_slot_create($C, ''rc-a'', ''rc-ev'', now() + interval ''1 day 1 hour'', now() + interval ''1 day 2 hours'', 8)');
select pg_temp.refused('slot.create: a plain member cannot', 4,
  'rush.cmd_slot_create($C, ''rc-a'', ''rc-ev'', now() + interval ''1 day 1 hour'', now() + interval ''1 day 2 hours'', 8)');
select pg_temp.refused('slot.create: a cycle id from another cycle is refused', 2,
  'rush.cmd_slot_create($C, ''rc-b'', ''rc-ev'', now() + interval ''1 day 1 hour'', now() + interval ''1 day 2 hours'', 8)');
select pg_temp.okc('event.set_grading: the Board turns on member grading', 2, 'rush.cmd_event_set_grading($C, ''rc-a'', ''rc-ev'', true)');
select pg_temp.refused('event.set_grading: a plain member cannot', 4, 'rush.cmd_event_set_grading($C, ''rc-a'', ''rc-ev'', false)');
select pg_temp.refused('event.set_grading: a cycle id from another cycle is refused', 2, 'rush.cmd_event_set_grading($C, ''rc-b'', ''rc-ev'', false)');

-- ----------------------------------------------------------------- case groups
select pg_temp.okc('group.create: the Board creates a team', 2, 'rush.cmd_group_create($C, ''rc-a'', ''Team 1'', ''Prompt'')');
select pg_temp.refused('group.create: a plain member cannot', 4, 'rush.cmd_group_create($C, ''rc-a'', ''Team X'', '''')');
reset role;
create temp table grp as select id from rush.case_groups where cycle_id = 'rc-a' and name = 'Team 1';
grant all on grp to public;
set local role authenticated;
select pg_temp.okc('group.assign: the Board places an applicant', 2,
  format('rush.cmd_group_assign($C, ''rc-a'', %L, ''rc-app-grp'')', (select id from grp)));
select pg_temp.refused('group.assign: a plain member cannot', 4,
  format('rush.cmd_group_assign($C, ''rc-a'', %L, ''rc-app-grp'')', (select id from grp)));
select pg_temp.refused('group.assign: a cycle id from another cycle is refused', 2,
  format('rush.cmd_group_assign($C, ''rc-b'', %L, ''rc-app-grp'')', (select id from grp)));
select pg_temp.refused('group.assign: an applicant from another cycle is refused', 2,
  format('rush.cmd_group_assign($C, ''rc-a'', %L, ''rc-app-b'')', (select id from grp)));
select pg_temp.refused('group.unassign: a plain member cannot', 4,
  format('rush.cmd_group_unassign($C, ''rc-a'', %L, ''rc-app-grp'')', (select id from grp)));
select pg_temp.refused('group.unassign: a cycle id from another cycle is refused', 2,
  format('rush.cmd_group_unassign($C, ''rc-b'', %L, ''rc-app-grp'')', (select id from grp)));
select pg_temp.okc('group.unassign: the Board takes them out', 2,
  format('rush.cmd_group_unassign($C, ''rc-a'', %L, ''rc-app-grp'')', (select id from grp)));
select pg_temp.refused('group.delete: a plain member cannot', 4, format('rush.cmd_group_delete($C, ''rc-a'', %L)', (select id from grp)));
select pg_temp.refused('group.delete: a cycle id from another cycle is refused', 2, format('rush.cmd_group_delete($C, ''rc-b'', %L)', (select id from grp)));
select pg_temp.okc('group.delete: the Board deletes the empty team', 2, format('rush.cmd_group_delete($C, ''rc-a'', %L)', (select id from grp)));
select pg_temp.okc('group.form: the Board forms teams', 2, 'rush.cmd_group_form($C, ''rc-a'', 3)');
select pg_temp.refused('group.form: the Panel cannot', 3, 'rush.cmd_group_form($C, ''rc-a'', 3)');

-- ------------------------------------------------------- cycle and rubric setup
select pg_temp.refused('cycle.set_window: the committee cannot', 5,
  'rush.cmd_cycle_set_window($C, ''rc-a'', ''2026-09-08T23:30:00Z'', ''2026-09-11T15:00:00Z'')');
select pg_temp.refused('cycle.set_window: nobody without access can', 6,
  'rush.cmd_cycle_set_window($C, ''rc-a'', ''2026-09-08T23:30:00Z'', ''2026-09-11T15:00:00Z'')');
select pg_temp.refused('cycle.set_questions: the committee cannot', 5, 'rush.cmd_cycle_set_questions($C, ''rc-a'', ''[]''::jsonb)');
select pg_temp.refused('rubric.set_criteria: the committee cannot', 5,
  'rush.cmd_rubric_set_criteria($C, ''rc-a'', ''rc-r-rub'', ''[{"key":"fit","name":"Fit","weight":100}]''::jsonb)');
select pg_temp.refused('rubric.set_criteria: a cycle id from another cycle is refused', 2,
  'rush.cmd_rubric_set_criteria($C, ''rc-b'', ''rc-r-rub'', ''[{"key":"fit","name":"Fit","weight":100}]''::jsonb)');
select pg_temp.okc('rubric.set_criteria: the Board writes the scoring guide', 2,
  'rush.cmd_rubric_set_criteria($C, ''rc-a'', ''rc-r-rub'', ''[{"key":"fit","name":"Fit","weight":100}]''::jsonb)');

-- ---------------------------------------------------------------- Hash room
select pg_temp.refused('hash.set_stage: the committee cannot', 5, 'rush.cmd_hash_set_stage($C, ''rc-a'', ''GROUP_CASE'', 2)');
select pg_temp.refused('hash.set_stage: a plain member cannot', 4, 'rush.cmd_hash_set_stage($C, ''rc-a'', null, null)');
select pg_temp.okc('hash.set_stage: the Board opens a stage', 2, 'rush.cmd_hash_set_stage($C, ''rc-a'', ''GROUP_CASE'', 2)');
select pg_temp.refused('hash.set_presenting: a plain member cannot', 4, 'rush.cmd_hash_set_presenting($C, ''rc-a'', ''rc-app-h1'')');
select pg_temp.refused('hash.set_presenting: a cycle id from another cycle is refused', 2, 'rush.cmd_hash_set_presenting($C, ''rc-b'', ''rc-app-h1'')');
select pg_temp.okc('hash.set_presenting: the Board points the phones', 2, 'rush.cmd_hash_set_presenting($C, ''rc-a'', ''rc-app-h1'')');
select pg_temp.refused('hash.open_ballot: a plain member cannot', 4, 'rush.cmd_hash_ballot($C, ''open'', ''rc-a'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.refused('hash.open_ballot: the Panel cannot outside the final stage', 3, 'rush.cmd_hash_ballot($C, ''open'', ''rc-a'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.refused('hash.open_ballot: a cycle id from another cycle is refused', 2, 'rush.cmd_hash_ballot($C, ''open'', ''rc-b'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.refused('hash.open_ballot: the Panel passes authorization for the final stage (the room then says it is not open)', 3,
  'rush.cmd_hash_ballot($C, ''open'', ''rc-a'', ''rc-app-h1'', ''FINAL'')', '55000');
select pg_temp.refused('hash.open_ballot: the committee cannot open the final stage', 5, 'rush.cmd_hash_ballot($C, ''open'', ''rc-a'', ''rc-app-h1'', ''FINAL'')');
select pg_temp.refused('hash.open_ballot: an unknown operation is bad input', 2, 'rush.cmd_hash_ballot($C, ''peek'', ''rc-a'', ''rc-app-h1'', ''GROUP_CASE'')', '22023');
select pg_temp.okc('hash.open_ballot: the Board opens a ballot', 2, 'rush.cmd_hash_ballot($C, ''open'', ''rc-a'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.act(4);
select rush.cast_hash_vote('rc-app-h1', 'YES', '');
select pg_temp.act(7);
select rush.cast_hash_vote('rc-app-h1', 'YES', '');
select pg_temp.refused('hash.seal_ballot: a plain member cannot', 4, 'rush.cmd_hash_ballot($C, ''seal'', ''rc-a'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.refused('hash.seal_ballot: a cycle id from another cycle is refused', 2, 'rush.cmd_hash_ballot($C, ''seal'', ''rc-b'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.okc('hash.seal_ballot: the Board seals it', 2, 'rush.cmd_hash_ballot($C, ''seal'', ''rc-a'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.refused('hash.reveal_ballot: a plain member cannot', 4, 'rush.cmd_hash_ballot($C, ''reveal'', ''rc-a'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.refused('hash.reveal_ballot: a cycle id from another cycle is refused', 2, 'rush.cmd_hash_ballot($C, ''reveal'', ''rc-b'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.okc('hash.reveal_ballot: the Board reveals it', 2, 'rush.cmd_hash_ballot($C, ''reveal'', ''rc-a'', ''rc-app-h1'', ''GROUP_CASE'')');
select pg_temp.refused('hash.apply_stage: a plain member cannot', 4, 'rush.cmd_hash_apply_stage($C, ''rc-a'', ''GROUP_CASE'', ''rc-app-h1'')');
select pg_temp.refused('hash.apply_stage: a cycle id from another cycle is refused', 2, 'rush.cmd_hash_apply_stage($C, ''rc-b'', ''GROUP_CASE'', ''rc-app-h1'')');
select pg_temp.refused('hash.apply_stage: applying all is refused to a plain member', 4, 'rush.cmd_hash_apply_stage($C, ''rc-a'', ''GROUP_CASE'', null)');
select pg_temp.okc('hash.apply_stage: the Board applies one result', 2, 'rush.cmd_hash_apply_stage($C, ''rc-a'', ''GROUP_CASE'', ''rc-app-h1'')');
select pg_temp.okc('hash.apply_stage: the Board applies every revealed result', 2, 'rush.cmd_hash_apply_stage($C, ''rc-a'', ''GROUP_CASE'', null)');
select pg_temp.okc('hash.set_presenting: null clears the cursor', 2, 'rush.cmd_hash_set_presenting($C, ''rc-a'', null)');
select pg_temp.okc('hash.set_stage: null closes the stage', 2, 'rush.cmd_hash_set_stage($C, ''rc-a'', null, null)');

-- -------------------------------------------------------------- sign-in checks
select pg_temp.refused('a caller with no session is refused (42501)', 0, 'rush.cmd_applicant_add($C, ''rc-a'', ''Ghost'', ''ghost@umich.edu'')');
select pg_temp.refused('a signed-in outsider is refused (42501)', 6, 'rush.cmd_applicant_add($C, ''rc-a'', ''Ghost'', ''ghost@umich.edu'')');
select pg_temp.refused('an unknown cycle is refused like a forbidden one', 1, 'rush.cmd_applicant_add($C, ''no-such-cycle'', ''Ghost'', ''ghost@umich.edu'')');

-- ------------------------------------------------------------------- cloning
-- Cloning needs the source to be the only history: close the live cycle first.
reset role;
update rush.rush_cycles set status = 'CLOSED' where id = 'rc-a';
set local role authenticated;
select pg_temp.refused('cycle.clone: a Board member cannot', 2, 'rush.cmd_cycle_clone($C, ''rc-a'', ''Router clone'')');
select pg_temp.okc('cycle.clone: the Owner starts the next cycle', 1, 'rush.cmd_cycle_clone($C, ''rc-a'', ''Router clone'')');
-- The clone is a fresh draft: its window and questions are still open to change.
reset role;
create temp table clone as select id from rush.rush_cycles where name = 'Router clone';
grant all on clone to public;
set local role authenticated;
select pg_temp.okc('cycle.set_window: the Owner sets the application window', 1,
  format('rush.cmd_cycle_set_window($C, %L, ''2026-09-08T23:30:00Z'', ''2026-09-11T15:00:00Z'')', (select id from clone)));
select pg_temp.okc('cycle.set_questions: the Owner sets the application questions', 1,
  format('rush.cmd_cycle_set_questions($C, %L, ''[{"key":"why","prompt":"Why MECG?","inputType":"long_text"}]''::jsonb)', (select id from clone)));

-- ----------------------------------------------------------------- the report
reset role;
select extensions.is(o.got, o.expect, o.label) from outcomes o order by o.id;
select extensions.is(
  (select count(*) from rush.event_log e where e.command_id = o.cid), 1::bigint, o.label || ' (one event, even after a replay)')
from outcomes o where o.expect = 'ok' order by o.id;
select extensions.is(
  (select count(*) from rush.event_log e where e.command_id = o.cid), 0::bigint, o.label || ' (no event when refused)')
from outcomes o where o.expect <> 'ok' order by o.id;
select extensions.is(
  (select count(*) from rush.command_receipts r where r.command_id = o.cid), 0::bigint, o.label || ' (a refusal leaves no receipt)')
from outcomes o where o.expect <> 'ok' order by o.id;

-- Event data is ids, state names and counts only: no free text from the request.
select extensions.is(
  (select count(*) from rush.event_log where command like 'membership.%' and data::text ~* 'Left the club'),
  0::bigint, 'the deactivation reason never reaches the event log');
select extensions.is(
  (select count(*) from rush.event_log where command = 'applicant.add' and data::text ~* 'walkin'),
  0::bigint, 'an applicant''s name and contact never reach the event log');

-- Shape: hardened definers closed to anon, open to signed-in users; helpers closed.
select extensions.is(
  (select count(*)::int from pg_proc p
   where p.pronamespace = 'rush'::regnamespace and p.proname like 'cmd\_%' and p.proname in (
     'cmd_membership_grant', 'cmd_membership_set_role', 'cmd_membership_deactivate', 'cmd_membership_restore',
     'cmd_applicant_add', 'cmd_application_set_status', 'cmd_application_advance_speed_dating',
     'cmd_assignment_assign', 'cmd_assignment_unassign', 'cmd_assignment_reassign', 'cmd_slot_create', 'cmd_event_set_grading',
     'cmd_group_create', 'cmd_group_form', 'cmd_group_assign', 'cmd_group_unassign', 'cmd_group_delete',
     'cmd_hash_set_stage', 'cmd_hash_ballot', 'cmd_hash_apply_stage', 'cmd_hash_set_presenting',
     'cmd_cycle_set_window', 'cmd_cycle_set_questions', 'cmd_rubric_set_criteria', 'cmd_cycle_clone')
     and p.prosecdef and p.proconfig @> array['search_path=""']
     and not has_function_privilege('anon', p.oid, 'EXECUTE')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  25, 'all 25 router functions are hardened definers: signed-in users only, never anon');
select extensions.ok(
  not has_function_privilege('authenticated', 'rush.router_require(text,text,text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.router_cycle_of(text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.router_same_cycle(text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.router_require(text,text,text,text,text)', 'EXECUTE'),
  'the authorization helpers are internal');

select extensions.finish();
rollback;
