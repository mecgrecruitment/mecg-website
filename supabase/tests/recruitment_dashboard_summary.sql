begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(10);

insert into auth.users(id, email, raw_user_meta_data)
select ('40000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'dashboard-' || n || '@example.invalid', jsonb_build_object('display_name', 'Dashboard test ' || n)
from generate_series(1, 4) n;
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'https://dashboard.example.invalid', id::text, id from rush.profiles where id::text like '40000000-%';

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values
  ('dashboard-fixture', 'Dashboard fixture', 'OPEN'), ('dashboard-other', 'Other dashboard cycle', 'CLOSED');
insert into rush.memberships(user_id, cycle_id, role) values
  ('40000000-0000-4000-8000-000000000001', 'dashboard-fixture', 'OWNER'),
  ('40000000-0000-4000-8000-000000000002', 'dashboard-fixture', 'PANEL'),
  ('40000000-0000-4000-8000-000000000003', 'dashboard-fixture', 'MEMBER'),
  ('40000000-0000-4000-8000-000000000004', 'dashboard-fixture', 'RECRUITMENT_COMMITTEE'),
  ('40000000-0000-4000-8000-000000000004', 'dashboard-other', 'RECRUITMENT_COMMITTEE');
insert into rush.pnms(id, name, contact, normalized_contact, uniqname)
select 'dashboard-person-' || n, 'Synthetic applicant ' || n, 'dash' || n || '@umich.edu', 'dash' || n || '@umich.edu', 'dash' || n
from generate_series(1, 1200) n;
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at)
select 'dashboard-application-' || n, 'dashboard-person-' || n, 'dashboard-fixture', 'IN_PROCESS', now()
from generate_series(1, 1200) n;
insert into rush.rounds(id, cycle_id, kind, name, status, weight) values
  ('dashboard-interview', 'dashboard-fixture', 'INTERVIEW', 'Interview', 'ACTIVE', 100),
  ('dashboard-screening', 'dashboard-fixture', 'APPLICATION_SCREEN', 'Screening', 'PUBLISHED', 0),
  ('dashboard-other-round', 'dashboard-other', 'INTERVIEW', 'Other cycle interview', 'FINALIZED', 100);
insert into rush.evaluation_assignments(round_id, application_id, evaluator_id, status)
select 'dashboard-interview', 'dashboard-application-' || n, '40000000-0000-4000-8000-000000000003',
  (array['SUBMITTED', 'LOCKED', 'ASSIGNED', 'IN_PROGRESS', 'RECUSED']::rush.assignment_status[])[1 + (n % 5)]
from generate_series(1, 1200) n;

insert into rush.events(id, cycle_id, name, status, starts_at, ends_at, checkin_opens_at, checkin_closes_at, checkin_token_digest)
select id, 'dashboard-fixture', id, 'PUBLISHED', now() + event_offset, now() + event_offset + interval '1 hour',
  now() + event_offset, now() + event_offset + interval '1 hour', id
from (values ('dashboard-past', interval '-1 day'), ('dashboard-next', interval '1 day'), ('dashboard-later', interval '2 days')) event(id, event_offset);
insert into rush.event_slots(id, event_id, starts_at, ends_at, capacity) values
  ('dashboard-slot-past', 'dashboard-past', now() - interval '1 day', now() - interval '23 hours', 8),
  ('dashboard-slot-next', 'dashboard-next', now() + interval '1 day', now() + interval '25 hours', 12),
  ('dashboard-slot-later', 'dashboard-later', now() + interval '2 days', now() + interval '49 hours', 20);
insert into rush.slot_rsvps(slot_id, application_id) values
  ('dashboard-slot-past', 'dashboard-application-1'),
  ('dashboard-slot-next', 'dashboard-application-2'),
  ('dashboard-slot-next', 'dashboard-application-3'),
  ('dashboard-slot-later', 'dashboard-application-1');
insert into rush.referrals(cycle_id, referrer_id, name, email, normalized_email, reason) values
  ('dashboard-fixture', '40000000-0000-4000-8000-000000000003', 'Fixture referral', 'referral@example.invalid', 'referral@example.invalid', 'Fixture'),
  ('dashboard-other', '40000000-0000-4000-8000-000000000003', 'Another cycle', 'other@example.invalid', 'other@example.invalid', 'Fixture');

set local role authenticated;
set local "request.jwt.claims" = '{"role":"authenticated","iss":"https://dashboard.example.invalid","sub":"40000000-0000-4000-8000-000000000001"}';
select extensions.is((select rounds from rush.recruitment_dashboard_summary('dashboard-fixture', now())),
  '[{"id":"dashboard-interview","name":"Interview","kind":"INTERVIEW","status":"ACTIVE","total":1200,"submitted":480,"open":480},{"id":"dashboard-screening","name":"Screening","kind":"APPLICATION_SCREEN","status":"PUBLISHED","total":0,"submitted":0,"open":0}]'::jsonb,
  'counts the full visible round, including more than the API row limit, and keeps empty rounds');
select extensions.is((select next_event_id from rush.recruitment_dashboard_summary('dashboard-fixture', now())), 'dashboard-next', 'finds the immediate upcoming event');
select extensions.is((select next_event_capacity from rush.recruitment_dashboard_summary('dashboard-fixture', now())), 12::bigint, 'counts next-event slot capacity only');
select extensions.is((select next_event_rsvps from rush.recruitment_dashboard_summary('dashboard-fixture', now())), 2::bigint, 'counts next-event visible RSVPs only');
select extensions.is((select referral_count from rush.recruitment_dashboard_summary('dashboard-fixture', now())), 1::bigint, 'counts only the selected cycle referrals');
select extensions.throws_ok($$ select rush.recruitment_dashboard_summary('dashboard-other', now()) $$, '42501', 'forbidden', 'Owner cannot read another cycle');

set local "request.jwt.claims" = '{"role":"authenticated","iss":"https://dashboard.example.invalid","sub":"40000000-0000-4000-8000-000000000002"}';
select extensions.is((select next_event_rsvps from rush.recruitment_dashboard_summary('dashboard-fixture', now())), 0::bigint, 'Panel aggregate preserves RSVP row access');

set local "request.jwt.claims" = '{"role":"authenticated","iss":"https://dashboard.example.invalid","sub":"40000000-0000-4000-8000-000000000003"}';
select extensions.throws_ok($$ select rush.recruitment_dashboard_summary('dashboard-fixture', now()) $$, '42501', 'forbidden', 'ordinary members cannot summarize the dashboard, including their own assignments');

set local "request.jwt.claims" = '{"role":"authenticated","iss":"https://dashboard.example.invalid","sub":"40000000-0000-4000-8000-000000000004"}';
select extensions.is((select rounds->0->>'submitted' from rush.recruitment_dashboard_summary('dashboard-fixture', now())), '480', 'active committee can see the visible evaluation progress');
select extensions.throws_ok($$ select rush.recruitment_dashboard_summary('dashboard-other', now()) $$, '42501', 'forbidden', 'committee does not get dashboard access to a closed cycle');

select * from extensions.finish();
rollback;
