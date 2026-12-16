-- Run with psql on a freshly migrated, disposable local database without seed data.
-- One warm read, then 200 reads of the same open ballot with 4,928 synthetic
-- votes across 154 applications. Measures database time only. Always rolls back.
\set ON_ERROR_STOP on
begin;
set local role postgres;
set local search_path = extensions, public;
do $$
begin
  if exists (select 1 from rush.auth_identities)
    or exists (select 1 from rush.applications)
    or exists (select 1 from rush.hash_live_observers where observer_id is not null) then
    raise exception 'Use a fresh local database with no seed data';
  end if;
end;
$$;

update rush.rush_cycles set status='CLOSED' where status in ('DRAFT','OPEN','IN_PROCESS','DECISION_LOCK');
insert into rush.rush_cycles(id,name,status,hash_stage,hash_quorum) values ('synthetic-split','Synthetic split','OPEN','GROUP_CASE',18);
insert into auth.users(id,email,raw_user_meta_data)
select ('75200000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,'mock-person-'||n||'@example.invalid','{"display_name":"Synthetic"}'::jsonb
from generate_series(1,32) n;
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'https://clerk.mecgmichigan.com', id::text, id from rush.profiles where id::text like '75200000-%';
insert into rush.memberships(user_id,cycle_id,role)
select ('75200000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,'synthetic-split',case when n=1 then 'OWNER' else 'MEMBER' end::rush.member_role
from generate_series(1,32) n;
update rush.hash_live_observers set observer_id = null,
  email_sha256=encode(sha256(convert_to('mock-person-'||seat||'@example.invalid','UTF8')),'hex');
select rush.pin_hash_live_observers();

insert into rush.pnms(id,name,contact,normalized_contact,uniqname)
select 'person-'||n,'Synthetic '||n,'mock'||n||'@umich.edu','mock'||n||'@umich.edu','mock'||n
from generate_series(1,154) n;
insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at)
select 'candidate-'||n,'person-'||n,'synthetic-split','GROUP_CASE',now()
from generate_series(1,154) n;
insert into rush.hash_ballot_openings(application_id,stage)
select 'candidate-'||n,'GROUP_CASE' from generate_series(1,154) n;
insert into rush.hash_votes (cycle_id, application_id, stage, voter_id, vote)
select 'synthetic-split','candidate-'||n,'GROUP_CASE',('75200000-0000-4000-8000-' || lpad(v::text,12,'0'))::uuid, (array['YES','NO','UNSURE'])[1+(v%3)]
from generate_series(1,154) n cross join generate_series(1,32) v;

analyze rush.hash_votes;
analyze rush.hash_ballot_openings;
analyze rush.applications;
set local role authenticated;
set local "request.jwt.claims" = '{"iss":"https://clerk.mecgmichigan.com","sub":"75200000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
begin
  if rush.hash_live_split('synthetic-split','candidate-60','GROUP_CASE') is distinct from
    '{"no":11,"yes":10,"stage":"GROUP_CASE","total":32,"unsure":11,"cycleId":"synthetic-split","applicationId":"candidate-60"}'::jsonb then
    raise exception 'Unexpected private count';
  end if;
end;
$$;

do $$
declare
  i int;
  t timestamptz;
  ms double precision[] = '{}';
begin
 for i in 1..200 loop
   t:=clock_timestamp();
   perform rush.hash_live_split('synthetic-split','candidate-60','GROUP_CASE');
   ms:=array_append(ms,1000 * extract(epoch from clock_timestamp()-t));
 end loop;
 raise notice 'split p50 and p95 ms = %',(select percentile_cont(array[0.5,0.95]) within group (order by d) from unnest(ms) d);
end;
$$;
rollback;
