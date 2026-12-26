-- A Group Case ballot stays blind until the owner reveals its sealed result. Use
-- the same fixture to verify immutable revealed tallies and stage application.
begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(90);

insert into auth.users(id, email, raw_user_meta_data) values
  ('40000000-0000-4000-8000-000000000001', 'sh-owner@example.invalid', '{"display_name":"Stage hash owner"}'::jsonb),
  ('40000000-0000-4000-8000-000000000002', 'sh-member-one@example.invalid', '{"display_name":"Stage hash member one"}'::jsonb),
  ('40000000-0000-4000-8000-000000000003', 'sh-member-two@example.invalid', '{"display_name":"Stage hash member two"}'::jsonb),
  ('40000000-0000-4000-8000-000000000004', 'sh-member-three@example.invalid', '{"display_name":"Stage hash member three"}'::jsonb),
  ('40000000-0000-4000-8000-000000000005', 'sh-committee@example.invalid', '{"display_name":"Stage hash committee"}'::jsonb);

-- rush_cycles_one_non_terminal_idx allows one live cycle at a time.
update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values
  ('40000000-0000-4000-8000-000000000011', 'Stage hash open cycle', 'OPEN');
insert into rush.memberships(user_id, cycle_id, role) values
  ('40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000011', 'OWNER'),
  ('40000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000011', 'MEMBER'),
  ('40000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000011', 'MEMBER'),
  ('40000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000011', 'MEMBER'),
  ('40000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000011', 'RECRUITMENT_COMMITTEE');

insert into rush.pnms(id, name, contact, normalized_contact, uniqname) values
  ('40000000-0000-4000-8000-000000000021', 'Alpha Applicant', 'shalpha@umich.edu', 'shalpha@umich.edu', 'shalpha'),
  ('40000000-0000-4000-8000-000000000022', 'Bravo Applicant', 'shbravo@umich.edu', 'shbravo@umich.edu', 'shbravo'),
  ('40000000-0000-4000-8000-000000000023', 'Charlie Applicant', 'shcharlie@umich.edu', 'shcharlie@umich.edu', 'shcharlie'),
  ('40000000-0000-4000-8000-000000000024', 'Delta Applicant', 'shdelta@umich.edu', 'shdelta@umich.edu', 'shdelta'),
  ('40000000-0000-4000-8000-000000000025', 'Echo Applicant', 'shecho@umich.edu', 'shecho@umich.edu', 'shecho');
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at) values
  ('40000000-0000-4000-8000-000000000031', '40000000-0000-4000-8000-000000000021', '40000000-0000-4000-8000-000000000011', 'GROUP_CASE', now()),
  ('40000000-0000-4000-8000-000000000032', '40000000-0000-4000-8000-000000000022', '40000000-0000-4000-8000-000000000011', 'GROUP_CASE', now()),
  ('40000000-0000-4000-8000-000000000033', '40000000-0000-4000-8000-000000000023', '40000000-0000-4000-8000-000000000011', 'GROUP_CASE', now()),
  ('40000000-0000-4000-8000-000000000034', '40000000-0000-4000-8000-000000000024', '40000000-0000-4000-8000-000000000011', 'GROUP_CASE', now()),
  ('40000000-0000-4000-8000-000000000035', '40000000-0000-4000-8000-000000000025', '40000000-0000-4000-8000-000000000011', 'INVITED', now());
insert into rush.rounds(id, cycle_id, kind, name, status, weight) values
  ('40000000-0000-4000-8000-000000000051', '40000000-0000-4000-8000-000000000011', 'GROUP_CASE', 'Group Case', 'ACTIVE', 40);
insert into rush.conflict_declarations(application_id, declarer_id, reason) values
  ('40000000-0000-4000-8000-000000000031', '40000000-0000-4000-8000-000000000004', 'Roommate');

-- 1. Nothing open yet, as MEMBER 1
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.is(
  (select count(*) from rush.hash_ballot('40000000-0000-4000-8000-000000000011')),
  0::bigint, 'the ballot is empty before a stage is open'
);
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'YES', '')$$,
  '55000', 'voting is not open', 'a vote before a stage is open is rejected'
);
select extensions.throws_ok(
  $$select rush.open_hash_stage('40000000-0000-4000-8000-000000000011', 'GROUP_CASE', 2)$$,
  '42501', 'forbidden', 'a member cannot open a stage hash'
);

-- 2. OWNER opens Group Case with quorum 2
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
select rush.open_hash_stage('40000000-0000-4000-8000-000000000011', 'GROUP_CASE', 2);
select extensions.is(rush.current_hash_stage('40000000-0000-4000-8000-000000000011'), 'GROUP_CASE', 'the owner opens the Group Case hash');
set local role postgres;
select extensions.is(
  (select hash_quorum from rush.rush_cycles where id = '40000000-0000-4000-8000-000000000011'),
  2, 'opening stores the quorum on the cycle'
);
set local role authenticated;
select extensions.throws_ok(
  $$select rush.open_hash_stage('40000000-0000-4000-8000-000000000011', 'GROUP_CASE', 2)$$,
  '55000', 'a hash is already open', 'opening a second stage while one is open is refused'
);

-- 3. Ballots
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.is(
  (select count(*) from rush.hash_ballot('40000000-0000-4000-8000-000000000011')),
  0::bigint, 'opening the stage alone does not disclose the roster'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'rush.hash_ballot_seals', 'SELECT')
  and not has_table_privilege('authenticated', 'rush.hash_ballot_openings', 'SELECT')
  and not has_function_privilege('authenticated', 'rush.control_hash_ballot(text,text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.reveal_hash_ballot(text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'rush.admin_hash_live(text)', 'EXECUTE'),
  'the snapshot and control internals cannot be read or called directly'
);
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000004","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'YES', '')$$,
  '42501', 'conflict declared for this applicant', 'a declared conflict blocks voting'
);

-- 4. Opening the stage does not authorize an applicant's ballot.
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000032', 'YES', '')$$,
  '55000', 'the facilitator has not opened voting for this applicant', 'direct voting is blocked before the facilitator opens it'
);
select extensions.throws_ok(
  $$select rush.open_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000032', 'GROUP_CASE')$$,
  '42501', 'forbidden', 'an ordinary member cannot open a ballot'
);
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.is(
  (select outcome from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000032'),
  'WAITING', 'the facilitator sees that an unopened ballot is waiting'
);
select rush.open_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE');
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.is(
  rush.member_hash_live('40000000-0000-4000-8000-000000000011', '') -> 'openApplicationIds',
  '["40000000-0000-4000-8000-000000000031"]'::jsonb, 'members receive only explicitly opened applicant ballots'
);
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000032', 'NO', '')$$,
  '55000', 'the facilitator has not opened voting for this applicant', 'opening one applicant does not open the next one'
);
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'UNSURE', 'saved before restart');
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
-- Roster visibility and write permission both reset on a same-stage reopening.
select rush.set_hash_presenting('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000032');
select rush.close_hash_stage('40000000-0000-4000-8000-000000000011');
select extensions.throws_ok(
  $$select rush.set_hash_presenting('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000032')$$,
  '55000', 'no Hash stage is open', 'a closed stage cannot accept a new presenter'
);
select rush.open_hash_stage('40000000-0000-4000-8000-000000000011', 'GROUP_CASE', 2);
select extensions.is(
  rush.admin_hash_live('40000000-0000-4000-8000-000000000011') ->> 'presentingId', null,
  'a resumed room clears its private preview cursor'
);
select extensions.is(
  (select (total_votes, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000031'),
  '(0,WAITING)', 'a saved vote is not disclosed while a resumed ballot waits for opening'
);
select extensions.is(
  (select count(*) from rush.hash_ballot('40000000-0000-4000-8000-000000000011')), 0::bigint,
  'a reopened stage never silently resumes an unsealed ballot'
);
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'YES', '')$$,
  '55000', 'the facilitator has not opened voting for this applicant', 'a stale phone cannot submit after a stage restart'
);
select rush.open_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE');
select extensions.is(
  (select (total_votes, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000031'),
  '(1,BLIND)', 'explicitly resuming a ballot preserves turnout and casts no additional votes'
);
set local role postgres;
select extensions.is(
  (select (vote, note)::text from rush.hash_votes where application_id = '40000000-0000-4000-8000-000000000031'),
  '(UNSURE,"saved before restart")', 'resuming a ballot preserves the original choice and note'
);
set local role authenticated;
select rush.open_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000032', 'GROUP_CASE');
select rush.open_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000033', 'GROUP_CASE');
select rush.open_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000034', 'GROUP_CASE');

-- Once the facilitator opens those applicants, each voter sees their eligible roster.
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.is(
  (select count(*) from rush.hash_ballot('40000000-0000-4000-8000-000000000011')),
  4::bigint, 'member one sees the four Group Case applicants'
);
select extensions.is(
  (select array_agg(name order by name) from rush.hash_ballot('40000000-0000-4000-8000-000000000011')),
  array['Alpha Applicant', 'Bravo Applicant', 'Charlie Applicant', 'Delta Applicant'],
  'the ballot lists Group Case applicants only, not the INVITED one'
);
set local role postgres;
update rush.applications set status = 'WITHDRAWN' where id = '40000000-0000-4000-8000-000000000032';
set local role authenticated;
select extensions.ok(
  not exists(select 1 from rush.hash_ballot('40000000-0000-4000-8000-000000000011') where id = '40000000-0000-4000-8000-000000000032'),
  'a withdrawn applicant leaves the ballot even after voting opened'
);
set local role postgres;
update rush.applications set status = 'GROUP_CASE' where id = '40000000-0000-4000-8000-000000000032';
set local role authenticated;
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000004","role":"authenticated"}';
select extensions.is(
  (select array_agg(id order by id) from rush.hash_ballot('40000000-0000-4000-8000-000000000011')),
  array['40000000-0000-4000-8000-000000000032', '40000000-0000-4000-8000-000000000033', '40000000-0000-4000-8000-000000000034'],
  'a declared conflict hides Alpha from member three'
);

-- 5. Votes
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'YES', 'first note');
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000032', 'NO', '');
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000033', 'YES', '');
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000034', 'YES', '');
select extensions.ok(
  rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'YES', 'second note'),
  'a member can change their vote while the stage is open'
);
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000003';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000003","role":"authenticated"}';
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'YES', 'strong at the table');
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000032', 'NO', '');
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000033', 'NO', '');
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000005';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000005","role":"authenticated"}';
select extensions.ok(
  rush.cast_hash_vote('40000000-0000-4000-8000-000000000034', 'YES', ''),
  'a recruitment committee member can vote at Group Case'
);
set local role postgres;
select extensions.is(
  (select count(*) from rush.hash_votes where application_id = '40000000-0000-4000-8000-000000000031' and voter_id = '40000000-0000-4000-8000-000000000002' and stage = 'GROUP_CASE'),
  1::bigint, 'recasting keeps one row per applicant, voter and stage'
);
select extensions.is(
  (select note from rush.hash_votes where application_id = '40000000-0000-4000-8000-000000000031' and voter_id = '40000000-0000-4000-8000-000000000002' and stage = 'GROUP_CASE'),
  'second note', 'recasting updates the note'
);

-- 5. Tally and notes are board-only
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.hash_tally('40000000-0000-4000-8000-000000000011')$$,
  '42501', 'board role required', 'a member cannot read the tally'
);
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.is(
  (select (yes_count, no_count, unsure_count, total_votes, quorum, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000031'),
  '(0,0,0,2,2,BLIND)', 'quorum exposes turnout while choices are still blind'
);
select extensions.is((select count(*) from rush.hash_notes('40000000-0000-4000-8000-000000000011')), 0::bigint, 'vote notes are sealed as well');
select extensions.is(rush.apply_stage_hash_results('40000000-0000-4000-8000-000000000011'), 0, 'bulk apply skips every ballot still blind');
select extensions.throws_ok(
  $$select rush.apply_stage_hash_result('40000000-0000-4000-8000-000000000031')$$,
  '55000', 'reveal the sealed ballot before applying the result', 'individual apply requires a reveal'
);
select extensions.throws_ok(
  $$select rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE')$$,
  '55000', 'seal the ballot before revealing the result', 'even quorum cannot reveal an unsealed ballot'
);
select extensions.throws_ok(
  $$select rush.seal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'SPEED_DATING')$$,
  '55000', 'the Hash stage changed. Reload the room', 'a stale deck cannot seal another stage'
);
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.seal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE')$$,
  '42501', 'forbidden', 'an ordinary member cannot seal ballots'
);
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000034', 'NO', '', '40000000-0000-4000-8000-000000000011', 'SPEED_DATING')$$,
  '55000', 'the Hash stage changed. Reload before voting', 'a stale member ballot cannot write into another stage'
);
set local role postgres;
update rush.profiles set active = false where id = '40000000-0000-4000-8000-000000000002';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000034', 'NO', '', '40000000-0000-4000-8000-000000000011', 'GROUP_CASE')$$,
  '42501', 'membership required', 'an inactive profile cannot vote'
);
set local role postgres;
update rush.profiles set active = true where id = '40000000-0000-4000-8000-000000000002';
set local role authenticated;
select extensions.ok(rush.cast_hash_vote('40000000-0000-4000-8000-000000000034', null, ''), 'a member can withdraw their vote before sealing');
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.seal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000034', 'GROUP_CASE')$$,
  '55000', 'not enough votes yet', 'withdrawing before seal can put the ballot back below quorum'
);
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000034', 'YES', '');
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
select rush.seal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE');
select rush.seal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000032', 'GROUP_CASE');
select rush.seal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000033', 'GROUP_CASE');
select rush.seal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000034', 'GROUP_CASE');
select extensions.is(
  rush.seal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE'),
  '{"applicationId":"40000000-0000-4000-8000-000000000031","total":2,"quorum":2,"outcome":"SEALED","yes":0,"no":0,"unsure":0}'::jsonb,
  'seal and its retries return turnout only'
);
select extensions.is(
  (select (yes_count, no_count, unsure_count, total_votes, quorum, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000031'),
  '(0,0,0,2,2,SEALED)', 'the room sees only turnout until the explicit reveal'
);
select extensions.ok(
  rush.admin_hash_live('40000000-0000-4000-8000-000000000011') @>
    '{"stage":"GROUP_CASE","presentingId":null,"tally":[{"application_id":"40000000-0000-4000-8000-000000000031","outcome":"SEALED","total_votes":2,"yes_count":0,"no_count":0,"unsure_count":0}]}'::jsonb,
  'the projector snapshot carries the same stage and masked aggregate'
);
select extensions.is((select count(*) from rush.hash_notes('40000000-0000-4000-8000-000000000011')), 0::bigint, 'sealed vote notes remain hidden before reveal');
select extensions.is(rush.apply_stage_hash_results('40000000-0000-4000-8000-000000000011'), 0, 'bulk apply skips sealed and unrevealed ballots');
select extensions.throws_ok(
  $$select rush.apply_stage_hash_result('40000000-0000-4000-8000-000000000031')$$,
  '55000', 'reveal the sealed ballot before applying the result', 'a sealed ballot still cannot be recorded'
);
select extensions.throws_ok(
  $$select rush.open_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE')$$,
  '55000', 'the ballot is already sealed', 'the facilitator cannot reopen a sealed ballot'
);
select extensions.throws_ok(
  $$select rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'FINAL')$$,
  '55000', 'the Hash stage changed. Reload the room', 'a stale room cannot reveal a different stage'
);
select rush.set_hash_presenting('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031');
select rush.close_hash_stage('40000000-0000-4000-8000-000000000011');
select rush.open_hash_stage('40000000-0000-4000-8000-000000000011', 'GROUP_CASE', 5);
select extensions.is(
  rush.admin_hash_live('40000000-0000-4000-8000-000000000011') ->> 'presentingId', null,
  'a resumed room does not republish the previous presenter cursor'
);
select extensions.is(
  (select (total_votes, quorum, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000031'),
  '(2,2,SEALED)', 'a closed room retains the seal and its original quorum without revealing it'
);
set local role postgres;
insert into rush.conflict_declarations (application_id, declarer_id, reason)
values ('40000000-0000-4000-8000-000000000031', '40000000-0000-4000-8000-000000000001', 'roommate');
set local role authenticated;
select extensions.throws_ok(
  $$select rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE')$$,
  '42501', 'conflict declared for this applicant', 'an owner with a conflict cannot reveal the sealed ballot'
);
set local role postgres;
delete from rush.conflict_declarations
where application_id = '40000000-0000-4000-8000-000000000031' and declarer_id = '40000000-0000-4000-8000-000000000001';
select extensions.is(
  (select count(*) from rush.audit_events where action = 'HASH_BALLOT_SEALED' and resource_id = '40000000-0000-4000-8000-000000000031'),
  1::bigint, 'retrying seal writes one audit event'
);
select extensions.is(
  (select status::text from rush.applications where id = '40000000-0000-4000-8000-000000000031'),
  'GROUP_CASE', 'sealing the ballot does not apply the result'
);
set local role authenticated;
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'NO', '')$$,
  '55000', 'the ballot is sealed for discussion', 'a sealed ballot refuses changes'
);
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', null, '')$$,
  '55000', 'the ballot is sealed for discussion', 'a sealed ballot refuses withdrawals'
);
select extensions.throws_ok(
  $$select rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE')$$,
  '42501', 'forbidden', 'a member cannot reveal even a sealed result'
);
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.is(
  rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE'),
  '{"applicationId":"40000000-0000-4000-8000-000000000031","total":2,"quorum":2,"outcome":"OFFER","yes":2,"no":0,"unsure":0}'::jsonb,
  'the explicit reveal returns the anonymous snapshot'
);
select extensions.is(
  (select count(*) from rush.hash_tally('40000000-0000-4000-8000-000000000011') where outcome = 'SEALED'),
  3::bigint, 'revealing one applicant does not reveal the others'
);
select extensions.is(
  rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'GROUP_CASE') ->> 'outcome',
  'OFFER', 'a reveal retry returns the same aggregate'
);
set local role postgres;
select extensions.is(
  (select count(*) from rush.audit_events where action = 'HASH_BALLOT_REVEALED' and resource_id = '40000000-0000-4000-8000-000000000031'),
  1::bigint, 'a reveal retry does not double-log the action'
);
select extensions.is(
  (select status::text from rush.applications where id = '40000000-0000-4000-8000-000000000031'),
  'GROUP_CASE', 'revealing a ballot does not apply the result'
);
set local role authenticated;
select rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000032', 'GROUP_CASE');
select rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000033', 'GROUP_CASE');
select rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000034', 'GROUP_CASE');
select extensions.throws_ok(
  $$select rush.apply_stage_hash_result('40000000-0000-4000-8000-000000000031', '40000000-0000-4000-8000-000000000011', 'SPEED_DATING')$$,
  '55000', 'the Hash stage changed. Reload before recording a result', 'a stale deck cannot apply another stage'
);
select extensions.is(
  (select (yes_count, no_count, total_votes, quorum, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000031'),
  '(2,0,2,2,OFFER)', 'Alpha tallies two yes at quorum'
);
select extensions.is(
  (select (yes_count, no_count, total_votes, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000032'),
  '(0,2,2,REJECT)', 'Bravo tallies two no'
);
select extensions.is(
  (select (yes_count, no_count, total_votes, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000033'),
  '(1,1,2,REJECT)', 'Charlie ties and reads as a reject'
);
select extensions.is(
  (select (yes_count, no_count, total_votes, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000034'),
  '(2,0,2,OFFER)', 'Delta counts the committee vote'
);
select extensions.ok(
  exists (select 1 from rush.hash_notes('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000031' and note = 'strong at the table'),
  'the owner reads the Alpha note'
);
select extensions.is(
  (select array_agg(distinct k) from rush.hash_notes('40000000-0000-4000-8000-000000000011') n, jsonb_object_keys(to_jsonb(n)) k),
  array['application_id', 'note'], 'notes expose no voter column'
);

-- 6. Applying results
select extensions.is(rush.apply_stage_hash_result('40000000-0000-4000-8000-000000000031'), 'IN_PROCESS', 'a yes majority moves Alpha to IN_PROCESS');
select extensions.is(rush.apply_stage_hash_result('40000000-0000-4000-8000-000000000032'), 'REJECTED', 'a no majority rejects Bravo');
select extensions.is(rush.apply_stage_hash_result('40000000-0000-4000-8000-000000000033'), 'REJECTED', 'a tie rejects Charlie');
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.is(
  (select array_agg(id) from rush.hash_ballot('40000000-0000-4000-8000-000000000011')),
  array['40000000-0000-4000-8000-000000000034'], 'applied applicants drop off the ballot'
);
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.apply_stage_hash_results('40000000-0000-4000-8000-000000000011', 'SPEED_DATING')$$,
  '55000', 'the Hash stage changed. Reload before recording a result', 'a stale bulk action cannot record the current stage'
);
select extensions.is(rush.apply_stage_hash_results('40000000-0000-4000-8000-000000000011', 'GROUP_CASE'), 1, 'the bulk apply moves the one remaining revealed applicant');
set local role postgres;
select extensions.is(
  (select status::text from rush.applications where id = '40000000-0000-4000-8000-000000000034'),
  'IN_PROCESS', 'the bulk apply moves Delta to IN_PROCESS'
);

-- 7. Closing keeps the votes
set local role authenticated;
select rush.close_hash_stage('40000000-0000-4000-8000-000000000011');
select extensions.is(rush.current_hash_stage('40000000-0000-4000-8000-000000000011'), null, 'closing clears the open stage');
set local "request.jwt.claim.sub" = '40000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.is(
  (select count(*) from rush.hash_ballot('40000000-0000-4000-8000-000000000011')),
  0::bigint, 'the ballot is empty after closing'
);
set local role postgres;
select extensions.is(
  (select count(*) from rush.hash_votes where cycle_id = '40000000-0000-4000-8000-000000000011' and stage = 'GROUP_CASE'),
  8::bigint, 'closing keeps every vote'
);

-- 8. A final reveal uses only final votes and stays separate from release.
update rush.rush_cycles set status = 'DECISION_LOCK' where id = '40000000-0000-4000-8000-000000000011';
update rush.rush_cycles set hash_quorum = 2 where id = '40000000-0000-4000-8000-000000000011';
update rush.rounds set status = 'FROZEN' where id = '40000000-0000-4000-8000-000000000051';
update rush.memberships set role = 'PANEL'
where user_id = '40000000-0000-4000-8000-000000000005' and cycle_id = '40000000-0000-4000-8000-000000000011';
insert into rush.rubrics(id, round_id, version, minimum_observed_criteria)
values ('hash-final-rubric', '40000000-0000-4000-8000-000000000051', 1, 1);
insert into rush.rubric_criteria(id, rubric_id, key, name, weight, required, position)
values ('hash-final-criterion', 'hash-final-rubric', 'evidence', 'Evidence', 100, true, 0);
insert into rush.evaluation_assignments(id, round_id, application_id, evaluator_id, status) values
  ('hash-final-one', '40000000-0000-4000-8000-000000000051', '40000000-0000-4000-8000-000000000031', '40000000-0000-4000-8000-000000000002', 'LOCKED'),
  ('hash-final-two', '40000000-0000-4000-8000-000000000051', '40000000-0000-4000-8000-000000000031', '40000000-0000-4000-8000-000000000003', 'LOCKED');
insert into rush.evaluations(id, assignment_id, evaluator_id, rubric_id, submitted_at)
select id, id, evaluator_id, 'hash-final-rubric', now()
from rush.evaluation_assignments where id in ('hash-final-one', 'hash-final-two');
insert into rush.criterion_ratings(evaluation_id, criterion_id, score) values
  ('hash-final-one', 'hash-final-criterion', 4), ('hash-final-two', 'hash-final-criterion', 4);
update rush.evaluations set status = 'LOCKED' where id in ('hash-final-one', 'hash-final-two');

set local role authenticated;
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000005","role":"authenticated"}';
select rush.open_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'FINAL');
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}';
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'NO', '');
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000003","role":"authenticated"}';
select rush.cast_hash_vote('40000000-0000-4000-8000-000000000031', 'NO', '');
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"40000000-0000-4000-8000-000000000005","role":"authenticated"}';
select extensions.is(
  (select (yes_count, no_count, total_votes, outcome)::text from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000031'),
  '(0,0,2,BLIND)', 'the final panel sees turnout only before sealing');
select extensions.throws_ok($$select rush.apply_hash_result('40000000-0000-4000-8000-000000000031')$$,
  '55000', 'reveal the sealed ballot before applying the result', 'a ready final decision still requires its own seal');
select extensions.is(
  rush.seal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'FINAL') ->> 'outcome',
  'SEALED', 'a final seal still hides vote direction');
select extensions.throws_ok($$select rush.apply_hash_result('40000000-0000-4000-8000-000000000031')$$,
  '55000', 'reveal the sealed ballot before applying the result', 'a panelist cannot apply a sealed, unrevealed final ballot');
select extensions.is(
  rush.reveal_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000031', 'FINAL') ->> 'outcome',
  'REJECT', 'a panelist can reveal the final votes without counting earlier votes');
select extensions.is((select count(*) from rush.decisions where application_id = '40000000-0000-4000-8000-000000000031'),
  0::bigint, 'reveal alone does not create a decision');
select extensions.lives_ok($$select rush.apply_hash_result('40000000-0000-4000-8000-000000000031')$$,
  'the panelist can record the sealed final result');
select extensions.is(
  (select (outcome, status, hash_derived, released_at is null)::text from rush.decisions where application_id = '40000000-0000-4000-8000-000000000031'),
  '(REJECT,LOCKED,t,t)', 'the final result is locked and awaits explicit release');

-- A status transition can close the room independently of close_hash_stage.
select rush.open_hash_ballot('40000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000034', 'FINAL');
set local role postgres;
update rush.rush_cycles set status = 'CLOSED', hash_stage = 'SPEED_DATING' where id = '40000000-0000-4000-8000-000000000011';
select extensions.is(rush.current_hash_stage('40000000-0000-4000-8000-000000000011'), null, 'a stale hash_stage cannot open a closed cycle');
update rush.rush_cycles set status = 'DECISION_LOCK' where id = '40000000-0000-4000-8000-000000000011';
set local role authenticated;
select extensions.is(
  (select outcome from rush.hash_tally('40000000-0000-4000-8000-000000000011') where application_id = '40000000-0000-4000-8000-000000000034'),
  'WAITING', 'resuming a final room requires an explicit opening for unsealed ballots'
);
select extensions.throws_ok(
  $$select rush.cast_hash_vote('40000000-0000-4000-8000-000000000034', 'YES', '')$$,
  '55000', 'the facilitator has not opened voting for this applicant', 'a previous final opening cannot authorize a new vote'
);

select * from extensions.finish();
rollback;
