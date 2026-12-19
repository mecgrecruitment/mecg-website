begin;
set local search_path = extensions, public;
select extensions.plan(1);

insert into rush.rush_cycles(id, name, status) values
  ('fall', 'member-standing fall', 'CLOSED'),
  ('spring', 'member-standing spring', 'CLOSED');
-- 1 board, 2 member (complete), 3 member (gaps), 4 panel only, 5 owner of another cycle, 6 inactive profile, 7 revoked membership
insert into auth.users(id, email, raw_user_meta_data) values
  ('aa400000-0000-4000-8000-000000000001', '01-member-standing@example.invalid', '{"display_name":"Board"}'),
  ('aa400000-0000-4000-8000-000000000002', '02-member-standing@example.invalid', '{"display_name":"Avery"}'),
  ('aa400000-0000-4000-8000-000000000003', '03-member-standing@example.invalid', '{"display_name":"Blake"}'),
  ('aa400000-0000-4000-8000-000000000004', '04-member-standing@example.invalid', '{"display_name":"Panelist"}'),
  ('aa400000-0000-4000-8000-000000000005', '05-member-standing@example.invalid', '{"display_name":"Other owner"}'),
  ('aa400000-0000-4000-8000-000000000006', '06-member-standing@example.invalid', '{"display_name":"Gone"}'),
  ('aa400000-0000-4000-8000-000000000007', '07-member-standing@example.invalid', '{"display_name":"Revoked"}');
update rush.profiles set active = true where id = 'aa400000-0000-4000-8000-000000000001';
update rush.profiles set active = true where id = 'aa400000-0000-4000-8000-000000000002';
update rush.profiles set active = true where id = 'aa400000-0000-4000-8000-000000000003';
update rush.profiles set active = true where id = 'aa400000-0000-4000-8000-000000000004';
update rush.profiles set active = true where id = 'aa400000-0000-4000-8000-000000000005';
update rush.profiles set active = false where id = 'aa400000-0000-4000-8000-000000000006';
update rush.profiles set active = true where id = 'aa400000-0000-4000-8000-000000000007';
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'aa400000-%'
on conflict (issuer, subject) do nothing;
insert into rush.memberships(cycle_id,user_id,role,active) values
 ('fall','aa400000-0000-4000-8000-000000000001','BOARD',true),('fall','aa400000-0000-4000-8000-000000000001','MEMBER',true),
 ('fall','aa400000-0000-4000-8000-000000000002','MEMBER',true),('fall','aa400000-0000-4000-8000-000000000003','MEMBER',true),
 ('fall','aa400000-0000-4000-8000-000000000004','PANEL',true),('spring','aa400000-0000-4000-8000-000000000005','OWNER',true),
 ('fall','aa400000-0000-4000-8000-000000000006','MEMBER',true),('fall','aa400000-0000-4000-8000-000000000007','MEMBER',false),
 ('fall','aa400000-0000-4000-8000-000000000002','PANEL',true);
update rush.memberships set created_at = now() - interval '60 days' where cycle_id in ('fall','spring');
-- Held (check-in closed): e1 (closed), e2 (published). Not held: draft, cancelled, future, live (check-in still open), other cycle.
insert into rush.events(id, cycle_id, status, name, starts_at, checkin_opens_at, checkin_closes_at, checkin_token_digest)
select id, cycle, status::rush.event_status, 'Synthetic event', starts_at, starts_at - interval '30 minutes', closes_at, 'standing-' || id
from (values
  ('e1', 'fall', 'CLOSED', now() - interval '10 days', now() - interval '10 days' + interval '2 hours'),
  ('e2', 'fall', 'PUBLISHED', now() - interval '1 day', now() - interval '22 hours'),
  ('e3', 'fall', 'DRAFT', now() - interval '1 day', now() - interval '20 hours'),
  ('e4', 'fall', 'CANCELLED', now() - interval '1 day', now() - interval '20 hours'),
  ('e5', 'fall', 'PUBLISHED', now() + interval '2 days', now() + interval '2 days 2 hours'),
  ('e7', 'fall', 'PUBLISHED', now() - interval '1 hour', now() + interval '1 hour'),
  ('e6', 'spring', 'CLOSED', now() - interval '3 days', now() - interval '3 days' + interval '2 hours')
) as fixture(id, cycle, status, starts_at, closes_at);
-- Late joiner: joined fall after e1 closed, so only e2 counts for them.
insert into auth.users(id, email, raw_user_meta_data) values
  ('aa400000-0000-4000-8000-000000000008', '08-member-standing@example.invalid', '{"display_name":"Late"}');
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'aa400000-%'
on conflict (issuer, subject) do nothing;
insert into rush.memberships(cycle_id,user_id,role,created_at) values('fall','aa400000-0000-4000-8000-000000000008','MEMBER',now()-interval '5 days');
insert into rush.member_checkins(member_id,event_id) values('aa400000-0000-4000-8000-000000000002','e1'),('aa400000-0000-4000-8000-000000000002','e2'),
 ('aa400000-0000-4000-8000-000000000002','e3'),('aa400000-0000-4000-8000-000000000002','e7'),('aa400000-0000-4000-8000-000000000003','e6'),
 ('aa400000-0000-4000-8000-000000000003','e4'),('aa400000-0000-4000-8000-000000000008','e2');
insert into rush.projects(id, slug, title) values ('p1','p1','Project one'), ('p2','p2','Project two');
insert into rush.project_members(project_id,user_id) values('p1','aa400000-0000-4000-8000-000000000002'),('p2','aa400000-0000-4000-8000-000000000002');
-- Avery: fall offer complete; an open spring checklist is ignored for fall. Blake: fall offer 2 of 5 done.
-- Board: accepted only in spring, so not tracked for fall. Declined offer ignored.
insert into rush.pnms(id,auth_user_id,name,contact,normalized_contact) values('n2','aa400000-0000-4000-8000-000000000002','Applicant n2','n2@example.invalid','n2@example.invalid'),('n3','aa400000-0000-4000-8000-000000000003','Applicant n3','n3@example.invalid','n3@example.invalid'),('n1','aa400000-0000-4000-8000-000000000001','Applicant n1','n1@example.invalid','n1@example.invalid');
insert into rush.applications(id,cycle_id,pnm_id,offer_response,offer_responded_at) values('a2spring','spring','n2','ACCEPTED',now()-interval '1 day'),('a2','fall','n2','ACCEPTED',now()-interval '30 days'),
 ('a3','fall','n3','ACCEPTED',now()-interval '20 days'),('a3x','fall','n1','DECLINED',now()-interval '5 days'),('a1','spring','n1','ACCEPTED',now()-interval '2 days');
insert into rush.member_onboarding_items(application_id, item_key, completed_at, completed_by)
select app, key, case when done then now() end,
  case when done then 'aa400000-0000-4000-8000-000000000001'::uuid end
from (
  select 'a2' as app, key, true as done
  from unnest(array['CONTACT_CONFIRMATION','ORIENTATION','COMMUNICATIONS_CHANNEL','PROFILE_SETUP','BOARD_HANDOFF']) as key
  union all select 'a2spring', 'CONTACT_CONFIRMATION', false
  union all select 'a1', 'CONTACT_CONFIRMATION', false
  union all select 'a3', key, key in ('CONTACT_CONFIRMATION','ORIENTATION')
    from unnest(array['CONTACT_CONFIRMATION','ORIENTATION','COMMUNICATIONS_CHANNEL','PROFILE_SETUP','BOARD_HANDOFF']) as key
  union all select 'a3x', 'CONTACT_CONFIRMATION', true
) as checklist;
create function pg_temp.act_as(person text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', person, true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'iss', 'http://127.0.0.1:54321/auth/v1', 'sub', person, 'role', 'authenticated')::text, true);
end;
$$;

create function pg_temp.expect_error(command text, expected text) returns void language plpgsql as $$
begin
  execute command;
  raise exception 'Expected SQLSTATE % from %', expected, command;
exception when others then
  if sqlstate <> expected then raise; end if;
end;
$$;
create function pg_temp.member(cycle text, uid text) returns jsonb language sql as $$
 select m from jsonb_array_elements(rush.member_standing(cycle)->'members') m where m->>'userId'=uid$$;
set local role authenticated;

-- Direct table access and internal helpers are denied.
do $$ begin perform pg_temp.act_as('aa400000-0000-4000-8000-000000000001'); end $$;
select pg_temp.expect_error($q$select * from rush.member_standing_settings$q$,'42501');
select pg_temp.expect_error($q$select rush.standing_is_board('fall')$q$,'42501');
select pg_temp.expect_error($q$select rush.standing_thresholds_json('fall')$q$,'42501');
do $$begin if (rush.member_standing_thresholds('fall')->>'minAttendancePct')::int<>50 then raise exception 'thresholds rpc wrong';end if;end$$;

-- Board of the cycle reads it; defaults apply until saved.
do $$declare r jsonb := rush.member_standing('fall'); begin
 if r->'thresholds'<>'{"minAttendancePct":50,"minProjects":1,"requireOnboarding":true,"revision":0,"updatedAt":null,"configured":false}'::jsonb then raise exception 'default thresholds wrong: %', r->'thresholds'; end if;
 -- Board, Avery, Blake. Not: panel-only, other cycle, inactive profile, revoked membership.
 if (select array_agg(m->>'name' order by m->>'name') from jsonb_array_elements(r->'members') m)<>array['Avery','Blake','Board','Late'] then raise exception 'member set wrong: %', r->'members'; end if;
end$$;
do $$declare a jsonb := pg_temp.member('fall','aa400000-0000-4000-8000-000000000002'); b jsonb := pg_temp.member('fall','aa400000-0000-4000-8000-000000000003');
 o jsonb := pg_temp.member('fall','aa400000-0000-4000-8000-000000000001'); l jsonb := pg_temp.member('fall','aa400000-0000-4000-8000-000000000008'); begin
 if (l->>'eventsAttended')::int<>1 or (l->>'eventsHeld')::int<>1 then raise exception 'late joiner wrong: %', l; end if;
 if a->'roles'<>'["MEMBER","PANEL"]'::jsonb or (a->>'eventsAttended')::int<>2 or (a->>'eventsHeld')::int<>2 or (a->>'projects')::int<>2
  or (a->>'onboardingDone')::int<>5 or (a->>'onboardingTotal')::int<>5 then raise exception 'Avery wrong: %', a; end if;
 if (b->>'eventsAttended')::int<>0 or (b->>'projects')::int<>0 or (b->>'onboardingDone')::int<>2 or (b->>'onboardingTotal')::int<>5 then raise exception 'Blake wrong: %', b; end if;
 if o->'onboardingDone'<>'null'::jsonb or o->'onboardingTotal'<>'null'::jsonb or o->'roles'<>'["BOARD","MEMBER"]'::jsonb then raise exception 'Board row wrong: %', o; end if;
 -- Counts only: no event, project or onboarding detail leaves the function.
 if exists(select 1 from jsonb_object_keys(a) k where k not in ('userId','name','roles','eventsAttended','eventsHeld','projects','onboardingDone','onboardingTotal')) then raise exception 'extra keys: %', a; end if;
end$$;

-- Ordinary members, panel-only, another cycle's owner and inactive people are refused.
do $$ begin perform pg_temp.act_as('aa400000-0000-4000-8000-000000000002'); end $$;
select pg_temp.expect_error($q$select rush.member_standing('fall')$q$,'42501');
select pg_temp.expect_error($q$select rush.save_member_standing_thresholds('fall',0,60,0,false)$q$,'42501');
select pg_temp.expect_error($q$select rush.member_standing_thresholds('fall')$q$,'42501');
do $$ begin perform pg_temp.act_as('aa400000-0000-4000-8000-000000000004'); end $$;
select pg_temp.expect_error($q$select rush.member_standing('fall')$q$,'42501');
do $$ begin perform pg_temp.act_as('aa400000-0000-4000-8000-000000000005'); end $$;
select pg_temp.expect_error($q$select rush.member_standing('fall')$q$,'42501');
select pg_temp.expect_error($q$select rush.save_member_standing_thresholds('fall',0,60,0,false)$q$,'42501');
do $$begin if jsonb_array_length(rush.member_standing('spring')->'members')<>1 then raise exception 'spring owner should see own cycle';end if;end$$;
do $$ begin perform pg_temp.act_as(''); end $$;
select pg_temp.expect_error($q$select rush.member_standing('fall')$q$,'42501');
select pg_temp.expect_error($q$select rush.member_standing(null)$q$,'42501');

-- Board saves thresholds with a revision; stale and invalid writes are refused.
do $$ begin perform pg_temp.act_as('aa400000-0000-4000-8000-000000000001'); end $$;
select pg_temp.expect_error($q$select rush.save_member_standing_thresholds('fall',0,101,1,true)$q$,'22023');
select pg_temp.expect_error($q$select rush.save_member_standing_thresholds('fall',0,50,11,true)$q$,'22023');
select pg_temp.expect_error($q$select rush.save_member_standing_thresholds('fall',0,50,1,null)$q$,'22023');
select pg_temp.expect_error($q$select rush.save_member_standing_thresholds('fall',-1,50,1,true)$q$,'22023');
do $$declare t jsonb := rush.save_member_standing_thresholds('fall',0,75,0,false); begin
 if (t->>'minAttendancePct')::int<>75 or (t->>'minProjects')::int<>0 or (t->>'requireOnboarding')::boolean or (t->>'revision')::int<>1 or not (t->>'configured')::boolean then raise exception 'save wrong: %', t; end if;
end$$;
select pg_temp.expect_error($q$select rush.save_member_standing_thresholds('fall',0,60,1,true)$q$,'55000');
do $$begin if (rush.member_standing('fall')->'thresholds'->>'minAttendancePct')::int<>75 then raise exception 'saved thresholds not read back';end if;end$$;
-- Spring keeps its own defaults, read through the RPC by spring's owner.
do $$ begin perform pg_temp.act_as('aa400000-0000-4000-8000-000000000005'); end $$;
do $$declare t jsonb := rush.member_standing_thresholds('spring'); begin
 if (t->>'minAttendancePct')::int<>50 or (t->>'configured')::boolean or (t->>'revision')::int<>0 then raise exception 'spring thresholds leaked: %', t;end if;end$$;
reset role;
do $$begin
 if (select (metadata->>'minAttendancePct')::int from rush.audit_events where action='MEMBER_STANDING_THRESHOLDS_SET')<>75
  or (select count(*) from rush.audit_events)<>1 then raise exception 'audit wrong';end if;
 if exists(select 1 from rush.member_standing_settings where cycle_id='spring') then raise exception 'spring should have no row';end if;
end$$;
select extensions.pass('member standing scenarios completed');
select * from extensions.finish();
rollback;
