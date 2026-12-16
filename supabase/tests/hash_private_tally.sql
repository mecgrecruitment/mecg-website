-- Synthetic, transaction-local pins. No real account or identity is required.
begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(40);
select extensions.ok(not has_table_privilege('authenticated','rush.hash_live_observers','SELECT')
  and not has_table_privilege('authenticated','rush.hash_live_observers','UPDATE')
  and not has_function_privilege('authenticated','rush.pin_hash_live_observers()','EXECUTE'),
  'no client can see or assign observers');
select extensions.ok(not has_function_privilege('anon','rush.hash_live_split(text,text,text)','EXECUTE')
  and not has_function_privilege('service_role','rush.hash_live_split(text,text,text)','EXECUTE'),
  'the private read needs an authenticated session');
update rush.hash_live_observers set observer_id = null,
  email_sha256 = encode(sha256(convert_to('split-' || seat || '@example.invalid', 'UTF8')), 'hex');
select rush.pin_hash_live_observers();
select extensions.is((select count(observer_id) from rush.hash_live_observers), 0::bigint, 'absent identities fail closed');

insert into auth.users(id, email, raw_user_meta_data)
select ('75000000-0000-4000-8000-00000000000' || n)::uuid, 'split-' || n || '@example.invalid', '{"display_name":"Same Name"}'::jsonb
from generate_series(1,5) n;
-- Only the current Clerk identities are candidates for a pin. Profile 5
-- deliberately shares the owner's email via a legacy sign-in during setup.
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'https://clerk.mecgmichigan.com', id::text, id from rush.profiles
where id::text like '75000000-%' and id <> '75000000-0000-4000-8000-000000000005';
update rush.profiles set primary_email = 'split-1@example.invalid' where id = '75000000-0000-4000-8000-000000000005';
update rush.profiles set primary_email = 'split-2@example.invalid' where id = '75000000-0000-4000-8000-000000000003';
select rush.pin_hash_live_observers();
select extensions.is((select count(observer_id) from rush.hash_live_observers), 1::bigint, 'an ambiguous address cannot claim a seat');
select extensions.is((select observer_id from rush.hash_live_observers where seat=1),
  '75000000-0000-4000-8000-000000000001'::uuid,'a legacy duplicate cannot block or claim the current account');
update rush.profiles set primary_email = 'split-5@example.invalid' where id = '75000000-0000-4000-8000-000000000005';
insert into rush.auth_identities(issuer, subject, app_user_id)
values ('https://clerk.mecgmichigan.com','75000000-0000-4000-8000-000000000005','75000000-0000-4000-8000-000000000005');
update rush.profiles set primary_email = 'split-3@example.invalid' where id = '75000000-0000-4000-8000-000000000003';
select rush.pin_hash_live_observers();
select extensions.is((select count(observer_id) from rush.hash_live_observers), 2::bigint, 'unique profiles fill both seats');
select extensions.throws_ok($$insert into rush.hash_live_observers (seat, email_sha256) values (3,repeat('0',64))$$,
  '23514', null, 'a third seat is impossible');

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT','OPEN','IN_PROCESS','DECISION_LOCK');
insert into rush.rush_cycles(id,name,status) values ('live-split','Synthetic split','OPEN');
insert into rush.memberships(user_id,cycle_id,role) values
  ('75000000-0000-4000-8000-000000000001','live-split','OWNER'),
  ('75000000-0000-4000-8000-000000000002','live-split','BOARD'),
  ('75000000-0000-4000-8000-000000000003','live-split','OWNER'),
  ('75000000-0000-4000-8000-000000000004','live-split','PANEL'),
  ('75000000-0000-4000-8000-000000000005','live-split','MEMBER');
insert into rush.pnms(id,name,contact,normalized_contact,uniqname)
values ('split-pnm','Test Applicant','splitpnm@umich.edu','splitpnm@umich.edu','splitpnm');
insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at)
values ('split-app','split-pnm','live-split','GROUP_CASE',now());

set local role authenticated;
set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.ok(rush.can_view_hash_live_split('live-split'), 'first pinned account has access');
select extensions.throws_ok($$select rush.hash_live_split('wrong-cycle','split-app','GROUP_CASE')$$,
  '42501', 'forbidden', 'even a pinned account needs the requested cohort');
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"75000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.ok(not rush.can_view_hash_live_split('live-split'), 'a legacy session cannot use the pinned profile');
set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75000000-0000-4000-8000-000000000001","role":"authenticated"}';
select rush.open_hash_stage('live-split','GROUP_CASE',2);
select extensions.is(rush.hash_live_split('live-split','split-app','GROUP_CASE'),null::jsonb,'no read before explicit opening');
select rush.open_hash_ballot('live-split','split-app','GROUP_CASE');
select extensions.is(rush.hash_live_split('live-split','split-app','GROUP_CASE')->>'total','0','open ballot starts empty');
select rush.cast_hash_vote('split-app','YES','private note','live-split','GROUP_CASE');
select extensions.is(rush.hash_live_split('live-split','split-app','FINAL'),null::jsonb,'wrong stage returns nothing');
select extensions.is(rush.hash_live_split('live-split','different-app','GROUP_CASE'),null::jsonb,'wrong applicant returns nothing');

set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75000000-0000-4000-8000-000000000003","role":"authenticated"}';
select extensions.ok(not rush.can_view_hash_live_split('live-split'), 'another owner with the same display name has no access');
select extensions.throws_ok($$select rush.hash_live_split('live-split','split-app','GROUP_CASE')$$,'42501','forbidden','another owner cannot read directly');
select rush.cast_hash_vote('split-app','NO','private note','live-split','GROUP_CASE');
set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75000000-0000-4000-8000-000000000004","role":"authenticated"}';
select extensions.throws_ok($$select rush.hash_live_split('live-split','split-app','GROUP_CASE')$$,'42501','forbidden','panel cannot read');
set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75000000-0000-4000-8000-000000000005","role":"authenticated"}';
select extensions.throws_ok($$select rush.hash_live_split('live-split','split-app','GROUP_CASE')$$,'42501','forbidden','member cannot read');
select rush.cast_hash_vote('split-app','UNSURE','private note','live-split','GROUP_CASE');

set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.is(rush.hash_live_split('live-split','split-app','GROUP_CASE'),
  '{"cycleId":"live-split","applicationId":"split-app","stage":"GROUP_CASE","yes":1,"no":1,"unsure":1,"total":3}'::jsonb,
  'second pinned account receives only counts and ballot identifiers');
select extensions.is(rush.admin_hash_live('live-split')->'tally'->0->>'yes_count','0','shared room stays blind for observers');
select extensions.is((select count(*) from rush.hash_votes where cycle_id = 'live-split'),0::bigint,'observers still cannot read other people’s votes');
set local role postgres;
update rush.memberships set role='MEMBER' where cycle_id='live-split' and user_id='75000000-0000-4000-8000-000000000002';
set local role authenticated;
select extensions.is(rush.hash_live_split('live-split','split-app','GROUP_CASE')->>'total','3','pinned member can read the open group ballot');
select extensions.throws_ok($$select rush.seal_hash_ballot('live-split','split-app','GROUP_CASE')$$,'42501',null,'private tally gives no facilitator privileges');
select extensions.ok(not (rush.member_hash_live('live-split','split-app') ? 'tally'), 'member polling stays blind even for the pinned member');
set local role postgres;
insert into rush.conflict_declarations(application_id,declarer_id,reason)
values ('split-app','75000000-0000-4000-8000-000000000002','Synthetic conflict');
set local role authenticated;
select extensions.is(rush.hash_live_split('live-split','split-app','GROUP_CASE'),null::jsonb,'conflicted observer cannot read');

set local role postgres;
update rush.memberships set active = false where cycle_id = 'live-split' and user_id='75000000-0000-4000-8000-000000000002';
set local role authenticated;
select extensions.throws_ok($$select rush.hash_live_split('live-split','split-app','GROUP_CASE')$$,'42501','forbidden','revoked membership takes effect on the next read');
set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75000000-0000-4000-8000-000000000001","role":"authenticated"}';
select rush.seal_hash_ballot('live-split','split-app','GROUP_CASE');
select extensions.is(rush.hash_live_split('live-split','split-app','GROUP_CASE'),null::jsonb,'seal ends the private read');
select rush.reveal_hash_ballot('live-split','split-app','GROUP_CASE');
select extensions.is(rush.hash_live_split('live-split','split-app','GROUP_CASE'),null::jsonb,'revealed results use the room only');
select rush.close_hash_stage('live-split');
set local role postgres;
update rush.rush_cycles set status = 'DECISION_LOCK' where id = 'live-split';
set local role authenticated;
select extensions.is(rush.hash_live_split('live-split','split-app','FINAL'),null::jsonb,'a new stage requires its own opening');
select rush.open_hash_ballot('live-split','split-app','FINAL');
select extensions.is(rush.hash_live_split('live-split','split-app','FINAL')->>'total','0','earlier votes do not carry into a new ballot');
select rush.cast_hash_vote('split-app','YES','','live-split','FINAL');
select extensions.is(rush.hash_live_split('live-split','split-app','FINAL')->>'yes','1','the current final vote is visible');
select rush.cast_hash_vote('split-app','NO','','live-split','FINAL');
select extensions.is(rush.hash_live_split('live-split','split-app','FINAL'),
  '{"cycleId":"live-split","applicationId":"split-app","stage":"FINAL","yes":0,"no":1,"unsure":0,"total":1}'::jsonb,
  'editing a vote replaces the old direction');
select rush.cast_hash_vote('split-app',null,'','live-split','FINAL');
select extensions.is(rush.hash_live_split('live-split','split-app','FINAL')->>'total','0','a withdrawn vote leaves the tally');
set local role postgres;
update rush.applications set status = 'WITHDRAWN' where id = 'split-app';
set local role authenticated;
select extensions.is(rush.hash_live_split('live-split','split-app','FINAL'),null::jsonb,'a withdrawn application leaves the ballot');
set local role postgres;
update rush.applications set status = 'OFFERED' where id = 'split-app';
set local role authenticated;
select extensions.is(rush.hash_live_split('live-split','split-app','FINAL'),null::jsonb,'a terminal applicant has no live split');
set local role postgres;
update rush.applications set status = 'IN_PROCESS' where id = 'split-app';
insert into rush.decisions (cycle_id, application_id, outcome, reason, created_by_id)
values ('live-split','split-app','OFFER','Synthetic decision','75000000-0000-4000-8000-000000000001');
set local role authenticated;
select extensions.is(rush.hash_live_split('live-split','split-app','FINAL'),null::jsonb,'a pending decision closes access even if an opening remains');
set local role postgres;
update rush.profiles set active = false where id='75000000-0000-4000-8000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select rush.hash_live_split('live-split','split-app','FINAL')$$,'42501','forbidden','a deactivated profile loses access');
set local role postgres;
update rush.profiles set active = true, primary_email = 'new-address@example.invalid' where id='75000000-0000-4000-8000-000000000001';
update rush.profiles set primary_email = 'split-1@example.invalid' where id='75000000-0000-4000-8000-000000000003';
select rush.pin_hash_live_observers();
set local role authenticated;
select extensions.ok(not rush.can_view_hash_live_split('live-split'), 'changed address suspends access');
set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75000000-0000-4000-8000-000000000003","role":"authenticated"}';
select extensions.ok(not rush.can_view_hash_live_split('live-split'), 'a recycled email never changes the pin');
set local role postgres;
update rush.memberships set active=true where cycle_id='live-split' and user_id='75000000-0000-4000-8000-000000000002';
update rush.rush_cycles set status='OPEN', hash_stage='APPLICATION' where id='live-split';
set local role authenticated;
set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.ok(not rush.can_view_hash_live_split('live-split'), 'a pinned member cannot read a committee-only vote');
select * from extensions.finish();
rollback;
