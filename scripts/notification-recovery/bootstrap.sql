-- Minimal, synthetic identity and message sources. Never connect to a project.
create role service_role bypassrls;
create schema auth;
create function auth.role() returns text language sql stable as $$ select current_setting('test.role', true) $$;
grant usage on schema rush to service_role;
create table rush.pnms(id text primary key, name text);
create table rush.applications(id text primary key, pnm_id text);
create table rush.decisions(id text primary key, application_id text, outcome text);
create table rush.rounds(id text primary key, name text, opens_at timestamptz, closes_at timestamptz);
create table rush.round_participations(id text primary key, application_id text, round_id text);
create table rush.evaluation_assignments(id text primary key, application_id text, round_id text, evaluator_id uuid);
create table rush.events(id text primary key, name text, starts_at timestamptz, location text);
insert into rush.rush_cycles(id) values ('cycle'),('other');
insert into rush.profiles(id) select ('00000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1,5) n;
insert into rush.memberships values
  ('cycle','00000000-0000-4000-8000-000000000001','BOARD',true),
  ('cycle','00000000-0000-4000-8000-000000000002','OWNER',true),
  ('cycle','00000000-0000-4000-8000-000000000003','RECRUITMENT_COMMITTEE',true),
  ('cycle','00000000-0000-4000-8000-000000000004','BOARD',false),
  ('cycle','00000000-0000-4000-8000-000000000005','PANEL',true);
insert into rush.pnms values ('person','Synthetic applicant');
insert into rush.applications values ('application','person');
insert into rush.decisions values ('decision','application','OFFER');
insert into rush.rounds values ('round','Speed Dating',now(),now()+interval '2 days');
insert into rush.round_participations values ('participation','application','round');
insert into rush.evaluation_assignments values ('assignment','application','round','00000000-0000-4000-8000-000000000001');
insert into rush.events values ('event','Test event',now(),'Test room');

-- Synthetic equivalents of the auth mapping and the original receipt key.
alter table rush.applications add column cycle_id text default 'cycle';
alter table rush.pnms add column auth_user_id uuid, add column contact text default 'synthetic@example.invalid';
alter table rush.profiles add column primary_email text default 'synthetic@example.invalid';
alter table rush.decisions add column cycle_id text default 'cycle', add column status text default 'RELEASED';
alter table rush.events add column cycle_id text default 'cycle', add column status text default 'CANCELLED';
alter table rush.rounds add column cycle_id text default 'cycle';
alter table rush.evaluation_assignments add column status text default 'ASSIGNED';
insert into rush.applications values ('second','person','cycle'),('other-cycle','person','other');
create function auth.uid() returns uuid language sql stable as $$select rush.actor_id()$$;
create function rush.has_cycle_capability(c text, cap text) returns boolean language sql stable as $$
  select cap = 'APPLICANT_OPERATIONS'
    and rush.has_cycle_role(c, array['BOARD','OWNER','RECRUITMENT_COMMITTEE']::rush.member_role[])
$$;
create table rush.mutation_receipts (
  actor_id uuid not null references rush.profiles(id), mutation_key text not null, operation text not null,
  result jsonb not null default '{}', created_at timestamptz not null default now(),
  primary key(actor_id,mutation_key)
);

-- Match the foundation grants used inside messages_read_internal.
grant usage on schema auth to authenticated;
grant select on rush.applications, rush.pnms to authenticated;
