-- Isolated, fictional intake. Use the actual window, phase and prompt writers.
alter table rush.rush_cycles add column opens_at timestamptz, add column closes_at timestamptz,
  add column updated_at timestamptz default now();
alter table rush.applications add column draft_payload jsonb;
create table rush.application_questions(
  cycle_id text, key text, prompt text, input_type text, required boolean, sort_order int, options jsonb,
  word_limit integer, primary key(cycle_id, key)
);
insert into rush.rush_cycles(id,status) values ('draft','DRAFT');
insert into rush.memberships values ('draft','00000000-0000-4000-8000-000000000001','BOARD',true);
insert into rush.applications(id,cycle_id,status,draft_payload) values
  ('draft-application','draft','DRAFT','{"answers":{"welcome":"Kept","old":"Removed"}}');
