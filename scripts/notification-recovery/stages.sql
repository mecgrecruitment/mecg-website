-- The disposable database contains one populated cycle and one other cycle.
create type rush.application_status as enum ('DRAFT','SUBMITTED','NEEDS_INFO','ELIGIBLE','INVITED',
  'GROUP_CASE','IN_PROCESS','FINAL_REVIEW','OFFERED','WAITLISTED','REJECTED','WITHDRAWN');
alter table rush.applications add column status rush.application_status not null default 'SUBMITTED';
create table rush.conflict_declarations(application_id text, declarer_id uuid);
insert into rush.conflict_declarations values ('second','00000000-0000-4000-8000-000000000001');
alter table rush.rounds add column kind text default 'SPEED_DATING',
  add column created_at timestamptz default now();
alter table rush.round_participations alter column id set default gen_random_uuid()::text,
  add column rubric_id text, add column required_evaluators integer, add column assignment_policy jsonb,
  add column advanced_by uuid, add unique(round_id,application_id);
create table rush.rubrics(id text primary key, round_id text, version integer);
insert into rush.rounds (id, name, kind) values ('case', 'Group Case', 'GROUP_CASE');
insert into rush.rubrics values ('case-rubric','case',1);
insert into rush.applications values ('invited','person','cycle','INVITED'),('race-move','person','cycle','SUBMITTED');
