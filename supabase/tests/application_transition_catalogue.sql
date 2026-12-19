begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(10);

insert into auth.users(id, email, raw_user_meta_data)
values ('e4000000-0000-4000-8000-000000000001', 'transition-catalogue@example.invalid',
  '{"display_name":"Transition catalogue fixture"}');
insert into rush.auth_identities(issuer, subject, app_user_id)
values ('http://127.0.0.1:54321/auth/v1', 'e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001')
on conflict (issuer, subject) do nothing;
update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values ('app-moves', 'Application transition fixture', 'IN_PROCESS');
insert into rush.memberships(user_id, cycle_id, role)
values ('e4000000-0000-4000-8000-000000000001', 'app-moves', 'BOARD');
insert into rush.pnms(id, name, contact, normalized_contact)
values ('app-moves', 'Synthetic applicant', 'app-moves@example.invalid', 'app-moves@example.invalid');
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at)
values ('app-moves', 'app-moves', 'app-moves', 'SUBMITTED', now());

set local "request.jwt.claim.sub" = 'e4000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"e4000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;

select extensions.results_eq(
  $$select to_state from rush.state_transitions where machine = 'application' and from_state = 'SUBMITTED' order by to_state$$,
  $$values ('ELIGIBLE'::text), ('NEEDS_INFO'::text)$$,
  'the signed-in roster reads the same catalogue as the RPC');
select extensions.throws_ok(
  $$select rush.set_application_status('app-moves', 'GROUP_CASE')$$,
  '55000', 'invalid application transition', 'the old RPC rejects a skipped stage');
select extensions.lives_ok(
  $$select rush.cmd_application_set_status('e4000000-0000-4000-8000-000000000010', 'app-moves', 'app-moves', 'NEEDS_INFO')$$,
  'the registry command applies a catalogued move');
select extensions.lives_ok(
  $$select rush.set_application_status('app-moves', 'SUBMITTED')$$,
  'the old RPC can return a corrected application to submitted');

set local role postgres;
delete from rush.state_transitions
where machine = 'application' and from_state = 'SUBMITTED' and to_state = 'ELIGIBLE';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.cmd_application_set_status('e4000000-0000-4000-8000-000000000011', 'app-moves', 'app-moves', 'ELIGIBLE')$$,
  '55000', 'invalid application transition', 'removing a catalogue row stops the command');

set local role postgres;
insert into rush.state_transitions(machine, from_state, to_state, capability)
values ('application', 'SUBMITTED', 'ELIGIBLE', 'MANAGE_MEMBERSHIPS');
set local role authenticated;
select extensions.throws_ok(
  $$select rush.set_application_status('app-moves', 'ELIGIBLE')$$,
  '42501', 'forbidden', 'the writer enforces the capability named by the catalogue row');

set local role postgres;
update rush.applications set status = 'ELIGIBLE' where id = 'app-moves';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.set_application_status('app-moves', 'INVITED')$$,
  '55000', 'move to Speed Dating through advancement so the applicant is enrolled and staffed',
  'manual Speed Dating requires enrollment');
select extensions.throws_ok(
  $$select rush.set_application_status('app-moves', 'WITHDRAWN')$$,
  '55000', 'decision and withdrawal outcomes cannot be set manually', 'withdrawal keeps its dedicated workflow');

set local role postgres;
update rush.applications set status = 'INVITED' where id = 'app-moves';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.set_application_status('app-moves', 'GROUP_CASE')$$,
  '55000', 'Group Case round or rubric missing', 'advancing to Group Case checks round setup');

set local role postgres;
select extensions.is(
  (select status::text from rush.applications where id = 'app-moves'), 'INVITED',
  'a failed readiness check rolls back the state change');

select * from extensions.finish();
rollback;
