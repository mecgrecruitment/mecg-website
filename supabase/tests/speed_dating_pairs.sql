begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(15);

select extensions.has_table('rush', 'speed_dating_pairs', 'Speed Dating pairs exist');
select extensions.has_table('rush', 'speed_dating_pair_members', 'pair membership exists');
select extensions.has_table('rush', 'speed_dating_pair_claims', 'evaluator claims exist');
select extensions.col_is_pk('rush', 'speed_dating_pair_claims', array['pair_id', 'evaluator_id'], 'a member claims a pair at most once');
select extensions.hasnt_function('rush', 'replace_speed_dating_pairs', array['text', 'jsonb', 'boolean'], 'the Board no longer builds pairs');
select extensions.hasnt_function('rush', 'claim_speed_dating_pair', array['text'], 'claims happen when a group starts');
select extensions.ok(
  not has_table_privilege('authenticated', 'rush.speed_dating_pairs', 'SELECT')
  and not has_table_privilege('authenticated', 'rush.speed_dating_pair_members', 'SELECT')
  and not has_table_privilege('authenticated', 'rush.speed_dating_pair_claims', 'SELECT'),
  'pair data is exposed only through guarded functions'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'rush.speed_dating_pairs'::regclass),
  'pairs force row-level security'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'rush.speed_dating_pair_members'::regclass),
  'pair members force row-level security'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'rush.speed_dating_pair_claims'::regclass),
  'claims force row-level security'
);
select extensions.has_column('rush', 'speed_dating_pairs', 'session', 'a pair belongs to a session');
select extensions.has_column('rush', 'speed_dating_pair_members', 'session', 'pair membership carries the session');
select extensions.ok(
  not exists(select 1 from pg_constraint where conrelid = 'rush.speed_dating_pair_members'::regclass
    and conname in ('speed_dating_pair_members_round_id_session_application_id_key', 'speed_dating_pair_members_round_id_application_id_key')),
  'several evaluators at one table may each start a group for the same applicants'
);
-- PostgreSQL normalizes BETWEEN checks into >= / <= expressions, so exercise
-- the seat boundary with real rows instead of matching its SQL spelling.
insert into auth.users(id,email,raw_user_meta_data) values
 ('53000000-0000-4000-8000-000000000001','group-owner@example.invalid','{}');
update rush.rush_cycles set status='CLOSED' where status in ('DRAFT','OPEN','IN_PROCESS','DECISION_LOCK');
insert into rush.rush_cycles(id,name,status) values('pair-behavior-cycle','Group contract fixture','IN_PROCESS');
insert into rush.pnms(id,name,contact,normalized_contact)
 select 'pair-person'||n,'Synthetic person '||n,'pair'||n||'@example.invalid','pair'||n||'@example.invalid' from generate_series(1,4) n;
insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at)
 select 'pair-app'||n,'pair-person'||n,'pair-behavior-cycle','INVITED',now() from generate_series(1,4) n;
insert into rush.rounds(id,cycle_id,kind,name,status,weight) values('pair-behavior-round','pair-behavior-cycle','SPEED_DATING','Behavior fixture','ACTIVE',100);
insert into rush.speed_dating_pairs(id,round_id,label,created_by)
 values('pair-behavior-group','pair-behavior-round','Table 1','53000000-0000-4000-8000-000000000001');
select extensions.lives_ok($$insert into rush.speed_dating_pair_members(pair_id,round_id,application_id,position)
  select 'pair-behavior-group','pair-behavior-round','pair-app'||n,n from generate_series(1,3) n$$,'a group seats three applicants');
select extensions.throws_ok($$insert into rush.speed_dating_pair_members(pair_id,round_id,application_id,position)
  values('pair-behavior-group','pair-behavior-round','pair-app4',4)$$,'23514',null,'the physical seat constraint rejects seat four');

select * from extensions.finish();
rollback;
