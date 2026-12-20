-- Restore just the schema needed for the actual round status and aggregate
-- coverage functions. Scoring itself belongs to the complete pgTAP suite.
create type rush.round_status as enum ('DRAFT','PUBLISHED','ACTIVE','FROZEN','FINALIZED','ARCHIVED');
create type rush.cycle_status as enum ('DRAFT','OPEN','IN_PROCESS','DECISION_LOCK','CLOSED','ARCHIVED');
alter table rush.rounds add column status rush.round_status default 'ACTIVE';
alter table rush.rush_cycles alter column status drop default,
  alter column status type rush.cycle_status using status::rush.cycle_status;
create table rush.evaluations(
  id text primary key, assignment_id text, rubric_id text, status text, version integer, voided_at timestamptz
);
create function rush.evaluation_observation_quality(text) returns table(valid boolean)
  language sql stable as $$ select true $$;
insert into rush.rubrics values ('round-rubric','round',1);
update rush.evaluation_assignments set status = 'ASSIGNED' where id='assignment';
insert into rush.evaluations values ('observation','assignment','round-rubric','DRAFT',1,null);
insert into rush.rounds (id,name,kind) values ('race-close','Round close race','INTERVIEW');
insert into rush.rounds (id,name,kind,cycle_id) values ('other-round','Other','GROUP_CASE','other');
insert into rush.rounds (id,name,kind) values ('screening','Screening','APPLICATION_SCREEN');
