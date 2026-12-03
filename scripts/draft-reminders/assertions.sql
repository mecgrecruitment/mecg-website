-- Synthetic people: a draft due in a day, a draft due in a week, a submitted application,
-- an already-reminded draft, a closed cycle, and an evaluator with open work.
insert into rush.rush_cycles values ('soon', 'Winter 2027', 'OPEN', now() + interval '1 day'), ('later', 'Fall 2027', 'OPEN', now() + interval '7 days'), ('closed', 'Old', 'IN_PROCESS', now() + interval '1 day');
insert into rush.profiles values
  ('00000000-0000-0000-0000-000000000001', true, 'Draft Due', 'due@example.invalid'),
  ('00000000-0000-0000-0000-000000000002', true, '', 'later@example.invalid'),
  ('00000000-0000-0000-0000-000000000003', true, 'Submitted', 'done@example.invalid'),
  ('00000000-0000-0000-0000-000000000004', true, 'Reminded', 'reminded@example.invalid'),
  ('00000000-0000-0000-0000-000000000005', true, 'Closed Cycle', 'closed@example.invalid'),
  ('00000000-0000-0000-0000-000000000006', true, 'Evaluator', 'eval@example.invalid'),
  ('00000000-0000-0000-0000-000000000007', true, 'No Email', null);
insert into rush.pnms values ('p1', 'Draft Due', '00000000-0000-0000-0000-000000000001'), ('p2', 'Pnm Name', '00000000-0000-0000-0000-000000000002'), ('p3', 'Submitted', '00000000-0000-0000-0000-000000000003'), ('p4', 'Reminded', '00000000-0000-0000-0000-000000000004'), ('p5', 'Closed', '00000000-0000-0000-0000-000000000005'), ('p7', 'No Email', '00000000-0000-0000-0000-000000000007'), ('p8', 'Unclaimed', null);
insert into rush.applications values ('a1', 'p1', 'soon', 'DRAFT'), ('a2', 'p2', 'later', 'DRAFT'), ('a3', 'p3', 'soon', 'SUBMITTED'), ('a4', 'p4', 'soon', 'DRAFT'), ('a5', 'p5', 'closed', 'DRAFT'), ('a7', 'p7', 'soon', 'DRAFT'), ('a8', 'p8', 'soon', 'DRAFT');
insert into rush.reminders_sent(kind, subject_id, recipient_id) values ('APPLICATION_DRAFT', 'a4', '00000000-0000-0000-0000-000000000004');
insert into rush.rounds values ('r1', 'Speed Dating', 'ACTIVE', now() + interval '1 day');
insert into rush.evaluation_assignments values ('e1', 'r1', '00000000-0000-0000-0000-000000000006', 'ASSIGNED');

do $$
declare result jsonb; drafts jsonb;
begin
  perform set_config('test.role', 'authenticated', true);
  if rush.pending_reminders() <> '[]'::jsonb then raise exception 'non-service role saw reminders'; end if;
  perform set_config('test.role', 'service_role', true);
  result := rush.pending_reminders();
  select coalesce(jsonb_agg(r), '[]'::jsonb) into drafts from jsonb_array_elements(result) r where r->>'kind' = 'APPLICATION_DRAFT';
  if jsonb_array_length(drafts) <> 1 then raise exception 'expected exactly one draft reminder, got %', drafts; end if;
  if drafts->0->>'subjectId' <> 'a1' or drafts->0->>'email' <> 'due@example.invalid' or drafts->0->>'detail' <> 'Winter 2027' then raise exception 'wrong draft reminder %', drafts; end if;
  if (select count(*) from jsonb_array_elements(result) r where r->>'kind' = 'EVALUATION_DUE') <> 1 then raise exception 'evaluation reminder missing from %', result; end if;
  -- A blank display name falls back to the applicant's name once the reminder applies.
  update rush.rush_cycles set closes_at = now() + interval '1 day' where id = 'later';
  result := rush.pending_reminders();
  if not exists (select 1 from jsonb_array_elements(result) r where r->>'subjectId' = 'a2' and r->>'name' = 'Pnm Name') then raise exception 'blank display name did not fall back: %', result; end if;
  raise notice 'draft reminder assertions passed';
end $$;
