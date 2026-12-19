begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(50);

-- member votes; stranger has no membership; resting has an inactive profile;
-- committee sits on a CLOSED cycle's Recruitment Committee only.
insert into auth.users (id, email, raw_user_meta_data) values
  ('71000000-0000-4000-8000-000000000001', 'mhl-member@example.invalid', '{"display_name":"Hash member"}'),
  ('71000000-0000-4000-8000-000000000002', 'mhl-stranger@example.invalid', '{"display_name":"Stranger"}'),
  ('71000000-0000-4000-8000-000000000003', 'mhl-resting@example.invalid', '{"display_name":"Resting member"}'),
  ('71000000-0000-4000-8000-000000000004', 'mhl-committee@example.invalid', '{"display_name":"Closed committee"}'),
  ('71000000-0000-4000-8000-000000000005', 'mhl-grader@example.invalid', '{"display_name":"Grader"}'),
  ('71000000-0000-4000-8000-000000000006', 'mhl-board@example.invalid', '{"display_name":"Board"}'),
  ('71000000-0000-4000-8000-000000000007', 'mhl-panel@example.invalid', '{"display_name":"Synthetic panelist"}');
insert into rush.auth_identities (issuer, subject, app_user_id)
select 'https://mhl.example.invalid', id::text, id from rush.profiles where id::text like '71000000-%';
update rush.profiles set active = false where id = '71000000-0000-4000-8000-000000000003';

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles (id, name, status, hash_stage) values ('mhl-cycle', 'Hash live fixture', 'IN_PROCESS', 'GROUP_CASE');
insert into rush.rush_cycles (id, name, status) values ('mhl-closed', 'Closed fixture', 'CLOSED');
insert into rush.memberships (user_id, cycle_id, role) values
  ('71000000-0000-4000-8000-000000000001', 'mhl-cycle', 'MEMBER'),
  ('71000000-0000-4000-8000-000000000003', 'mhl-cycle', 'MEMBER'),
  ('71000000-0000-4000-8000-000000000004', 'mhl-closed', 'RECRUITMENT_COMMITTEE'),
  ('71000000-0000-4000-8000-000000000005', 'mhl-cycle', 'MEMBER'),
  ('71000000-0000-4000-8000-000000000006', 'mhl-cycle', 'BOARD'),
  ('71000000-0000-4000-8000-000000000007', 'mhl-cycle', 'PANEL');

insert into rush.pnms (id, name, contact, normalized_contact, major, class_year) values
  ('mhl-pnm-a', 'Avery Presented', 'mhl-a@example.invalid', 'mhl-a@example.invalid', 'Economics', 'SOPHOMORE'),
  ('mhl-pnm-b', 'Blair Other', 'mhl-b@example.invalid', 'mhl-b@example.invalid', null, null),
  ('mhl-pnm-c', 'Casey Offballot', 'mhl-c@example.invalid', 'mhl-c@example.invalid', null, null),
  ('mhl-pnm-d', 'Drew Conflicted', 'mhl-d@example.invalid', 'mhl-d@example.invalid', null, null),
  ('mhl-pnm-draft', 'Synthetic Draft', 'mhl-draft@example.invalid', 'mhl-draft@example.invalid', null, null);
insert into rush.applications (id, pnm_id, cycle_id, status) values
  ('mhl-app-a', 'mhl-pnm-a', 'mhl-cycle', 'GROUP_CASE'),
  ('mhl-app-b', 'mhl-pnm-b', 'mhl-cycle', 'GROUP_CASE'),
  ('mhl-app-c', 'mhl-pnm-c', 'mhl-cycle', 'SUBMITTED'),
  ('mhl-app-d', 'mhl-pnm-d', 'mhl-cycle', 'GROUP_CASE'),
  ('mhl-app-draft', 'mhl-pnm-draft', 'mhl-cycle', 'DRAFT');
insert into rush.events (id, cycle_id, name, status, starts_at, ends_at, checkin_opens_at, checkin_closes_at, checkin_token_digest)
values ('mhl-event', 'mhl-cycle', 'Synthetic Event', 'PUBLISHED', now(), now() + interval '1 hour', now(), now() + interval '1 hour', 'mhl-digest');
insert into rush.checkins (event_id, pnm_id) values ('mhl-event', 'mhl-pnm-a');
insert into rush.event_impressions (event_id, application_id, member_id, tags, note) values
  ('mhl-event', 'mhl-app-a', '71000000-0000-4000-8000-000000000005', '{}', 'Synthetic observation for Avery');
insert into rush.conflict_declarations (application_id, declarer_id, reason) values
  ('mhl-app-d', '71000000-0000-4000-8000-000000000001', 'roommate');
update rush.applications set headshot_storage_path = '71000000-0000-4000-8000-000000000001/mhl-app-a/71000000-0000-4000-8000-000000000006.webp' where id = 'mhl-app-a';

-- One Group Case note on the presented applicant, written by the grader.
insert into rush.rounds (id, cycle_id, kind, name, status, weight) values ('mhl-round', 'mhl-cycle', 'GROUP_CASE', 'Group Case', 'ACTIVE', 100);
insert into rush.rubrics (id, round_id, version, minimum_observed_criteria) values ('mhl-rubric', 'mhl-round', 1, 1);
insert into rush.rubric_criteria (id, rubric_id, key, name, weight, required, position)
values ('mhl-criterion', 'mhl-rubric', 'group', 'Group discussion', 100, true, 1);
insert into rush.evaluation_assignments (id, round_id, application_id, evaluator_id) values
  ('mhl-assignment', 'mhl-round', 'mhl-app-a', '71000000-0000-4000-8000-000000000005');
insert into rush.round_calibration_acknowledgements (round_id, rubric_id, evaluator_id) values ('mhl-round', 'mhl-rubric', '71000000-0000-4000-8000-000000000005');
insert into rush.evaluations (id, assignment_id, evaluator_id, rubric_id, status, evidence) values
  ('mhl-evaluation', 'mhl-assignment', '71000000-0000-4000-8000-000000000005', 'mhl-rubric', 'LOCKED', 'Pulled a quiet teammate in.');
insert into rush.criterion_ratings (id, evaluation_id, criterion_id, score, note)
values ('mhl-rating', 'mhl-evaluation', 'mhl-criterion', 4, 'Synthetic criterion note');

select extensions.ok(
  exists(select 1 from pg_proc p where p.oid = 'rush.member_hash_live(text,text)'::regprocedure and p.prosecdef and p.proconfig @> array['search_path=""']),
  'member_hash_live is a hardened security definer'
);
select extensions.ok(
  has_function_privilege('authenticated', 'rush.member_hash_live(text,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'rush.member_hash_live(text,text)', 'EXECUTE'),
  'only signed-in callers can poll the hash'
);

set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000006","role":"authenticated"}';
set local role authenticated;
select rush.set_hash_presenting('mhl-cycle', 'mhl-app-a');
select extensions.is(rush.admin_hash_live('mhl-cycle') ->> 'presentingId', 'mhl-app-a', 'staff can coordinate on an unopened applicant');
set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.is((select hash_presenting_application_id from rush.rush_cycles where id = 'mhl-cycle'), null, 'the shared cycle omits the unopened presenter id');
select extensions.is((select count(*) from rush.hash_pending_presenters where cycle_id = 'mhl-cycle'), 0::bigint, 'the private preview cursor is invisible to members under RLS');
select extensions.throws_ok($$select rush.set_hash_presenting('mhl-cycle', 'mhl-app-b')$$, '42501', 'forbidden', 'a voter cannot move the preview cursor');
select extensions.is(
  rush.member_hash_live('mhl-cycle', ''),
  '{"cycleId":"mhl-cycle","stage":"GROUP_CASE","presenting":null,"applicationId":null,"notes":[],"openApplicationIds":[],"sealedApplicationIds":[]}'::jsonb,
  'moving the presenter before opening discloses no applicant, name, notes or ballot'
);
select extensions.is(rush.member_hash_live('mhl-cycle', 'mhl-app-a') ->> 'applicationId', null, 'a guessed applicant id cannot fetch an unopened ballot');
select extensions.is((select count(*) from rush.hash_applicant_notes('mhl-app-a')), 0::bigint, 'the direct notes RPC hides unopened applicants');
select extensions.throws_ok($$select rush.authorize_headshot_access('mhl-app-a')$$, '42501', 'forbidden', 'an unopened ballot grants no portrait access');
select extensions.throws_ok($$select rush.admin_hash_live('mhl-cycle')$$, '42501', 'board role required', 'members cannot access the projector snapshot');
set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000005","role":"authenticated"}';
select extensions.lives_ok($$select rush.authorize_headshot_access('mhl-app-a')$$, 'an independent evaluator assignment still grants portrait access');

set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000006","role":"authenticated"}';
select rush.open_hash_ballot('mhl-cycle', 'mhl-app-b', 'GROUP_CASE');
select extensions.is((select hash_presenting_application_id from rush.rush_cycles where id = 'mhl-cycle'), null, 'opening someone else cannot publish the pending presenter');
select rush.open_hash_ballot('mhl-cycle', 'mhl-app-a', 'GROUP_CASE');
select extensions.is((select hash_presenting_application_id from rush.rush_cycles where id = 'mhl-cycle'), 'mhl-app-a', 'opening the matching applicant publishes the presenter atomically');
select rush.open_hash_ballot('mhl-cycle', 'mhl-app-d', 'GROUP_CASE');
set local role postgres;
insert into rush.hash_ballot_seals (application_id, stage, quorum, yes_count, no_count, unsure_count) values
  ('mhl-app-a', 'GROUP_CASE', 1, 1, 0, 0),
  ('mhl-app-d', 'GROUP_CASE', 1, 1, 0, 0);

set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
select extensions.lives_ok($$select rush.authorize_headshot_access('mhl-app-a')$$, 'the explicitly opened applicant has a portrait for discussion');
select extensions.is(rush.member_hash_live('mhl-cycle', '') -> 'openApplicationIds', '["mhl-app-b"]'::jsonb, 'only unsealed and unconflicted ballots accept votes');
select extensions.is(rush.member_hash_live('mhl-cycle', '') -> 'sealedApplicationIds', '["mhl-app-a"]'::jsonb, 'a voter sees which visible ballots cannot be edited');
select extensions.ok(
  not (rush.member_hash_live('mhl-cycle', '') ?| array['yes', 'no', 'votes', 'tally', 'quorum']),
  'the poll reveals no vote directions or counts to a voter'
);
select extensions.is(rush.member_hash_live('mhl-cycle', '') -> 'presenting' ->> 'id', 'mhl-app-a', 'a voter sees the presented applicant');
select extensions.is(rush.member_hash_live('mhl-cycle', '') -> 'presenting' ->> 'major', 'Economics', 'the presented row carries the ballot metadata');
select extensions.is(rush.member_hash_live('mhl-cycle', '') ->> 'applicationId', 'mhl-app-a', 'with no request the notes follow the presenter');
select extensions.is(rush.member_hash_live('mhl-cycle', '') -> 'notes', '[]'::jsonb, 'an opened ballot does not disclose notes from an active round');
set local role postgres;
update rush.rounds set status = 'FROZEN' where id = 'mhl-round';
set local role authenticated;
select extensions.is(rush.member_hash_live('mhl-cycle', '') -> 'notes', '[{"note": "Pulled a quiet teammate in.", "source": "GROUP_CASE"}]'::jsonb, 'closed-round notes are available to the ballot');
select extensions.is(
  rush.member_hash_live('mhl-cycle', '') -> 'notes',
  (select coalesce(jsonb_agg(jsonb_build_object('source', n.source, 'note', n.note)), '[]'::jsonb) from rush.hash_applicant_notes('mhl-app-a') n),
  'notes are exactly what hash_applicant_notes returns'
);
select extensions.is(rush.member_hash_live('mhl-cycle', 'mhl-app-b') ->> 'applicationId', 'mhl-app-b', 'a requested ballot applicant is shown');
select extensions.is(rush.member_hash_live('mhl-cycle', 'mhl-app-c') ->> 'applicationId', null, 'an applicant off the ballot is never shown');
select extensions.is(rush.member_hash_live('mhl-cycle', 'mhl-app-d') ->> 'applicationId', null, 'a conflicted applicant is never shown');
select extensions.is(rush.member_hash_live(null, '') ->> 'cycleId', 'mhl-cycle', 'without a selection the member''s workspace cycle is used');
select extensions.throws_ok($$select rush.member_hash_live('mhl-closed', '')$$, '42501', 'forbidden', 'a cycle the member does not belong to is refused');

set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000007","role":"authenticated"}';
select extensions.ok(
  (select name ~ '^Applicant [0-9A-F]{6}$' and major is null and class_year is null
   from rush.hash_ballot('mhl-cycle') where id = 'mhl-app-a'),
  'a blind panel ballot returns a code and no academic profile'
);
select extensions.is(
  rush.member_hash_live('mhl-cycle', '') -> 'presenting' ->> 'name',
  (select name from rush.hash_ballot('mhl-cycle') where id = 'mhl-app-a'),
  'the blind panel presenter uses the ballot code'
);
select extensions.is(rush.member_hash_live('mhl-cycle', '') -> 'notes', '[]'::jsonb, 'a blind panel ballot does not disclose free-text notes');
select extensions.is((select count(*) from rush.hash_applicant_notes('mhl-app-a')), 0::bigint, 'the notes helper honors panel blinding');
select extensions.throws_ok($$select rush.authorize_headshot_access('mhl-app-a')$$, '42501', 'forbidden', 'a blind panel vote does not grant portrait access');
select extensions.is(rush.member_hash_live('mhl-cycle', '') -> 'openApplicationIds', '["mhl-app-b"]'::jsonb, 'blinding preserves ballot eligibility');
select extensions.is((select count(*) from rush.pnms where id = 'mhl-pnm-a'), 0::bigint, 'panel membership alone grants no applicant identity read');
select extensions.is((select count(*) from rush.applications where id = 'mhl-app-draft'), 0::bigint, 'a blind panelist cannot read application drafts');
select extensions.is((select count(*) from rush.applications where id = 'mhl-app-a'), 1::bigint, 'a blind panelist can still read an eligible application row');
select extensions.is((select count(*) from rush.checkins where event_id = 'mhl-event'), 0::bigint, 'panel membership alone grants no attendance records');
select extensions.is((select count(*) from rush.event_impressions where event_id = 'mhl-event'), 0::bigint, 'blind panelists cannot read other reviewers’ raw impressions');
select extensions.is(rush.q_hash_board('mhl-cycle')->'impressionCounts', '{"mhl-app-a":1}'::jsonb, 'blind panelists retain aggregate impression counts');
select extensions.is((select evidence from rush.evaluations where id = 'mhl-evaluation'), null::text, 'blind panelists cannot read peer evidence');
select extensions.is((select (score, note)::text from rush.criterion_ratings where id = 'mhl-rating'), '(4,)', 'closed ratings retain their scores and withhold peer notes');
set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000005","role":"authenticated"}';
select extensions.is((select count(*) from rush.pnms where id = 'mhl-pnm-a'), 1::bigint, 'assigned graders retain the identity needed for their work');
select extensions.is((select note from rush.criterion_ratings where id = 'mhl-rating'), 'Synthetic criterion note', 'a grader retains their own note');
set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000006","role":"authenticated"}';
select extensions.is((select count(*) from rush.applications where id = 'mhl-app-draft'), 1::bigint, 'Board retains draft access for applicant operations');

set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.throws_ok($$select rush.member_hash_live(null, '')$$, '42501', 'forbidden', 'a signed-in person without a membership is refused');

set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';
select extensions.throws_ok($$select rush.member_hash_live('mhl-cycle', '')$$, '28000', 'unauthorized', 'an inactive profile is treated as signed out');

set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-000000000004","role":"authenticated"}';
select extensions.throws_ok($$select rush.member_hash_live('mhl-closed', '')$$, '42501', 'forbidden', 'a committee seat on a closed cycle has no workspace access');

set local "request.jwt.claims" = '{"iss":"https://mhl.example.invalid","sub":"71000000-0000-4000-8000-0000000000ff","role":"authenticated"}';
select extensions.throws_ok($$select rush.member_hash_live(null, '')$$, '28000', 'unauthorized', 'an unmapped sign-in is treated as signed out');

select * from extensions.finish();
rollback;
