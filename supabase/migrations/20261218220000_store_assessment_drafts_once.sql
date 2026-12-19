-- Replace the draft tables with private compatibility views. Existing
-- draft RPCs and imports retain their column, revision and receipt contracts.
begin;

lock table rush.evaluation_drafts, rush.screening_review_drafts,
  rush.assessments in access exclusive mode;

do $$
begin
  if exists (
    (select * from rush.legacy_assessment_rows where source in ('evaluation_draft', 'screening_draft')
     except all select * from rush.assessments where source in ('evaluation_draft', 'screening_draft'))
    union all
    (select * from rush.assessments where source in ('evaluation_draft', 'screening_draft')
     except all select * from rush.legacy_assessment_rows where source in ('evaluation_draft', 'screening_draft'))
  ) then
    raise exception 'assessment draft parity check failed';
  end if;
end;
$$;

alter table rush.assessments add constraint assessment_draft_shape check (
  (source not in ('evaluation_draft', 'screening_draft')) or (
    assignment_id = source_id and status = 'DRAFT' and version is null and revision is not null
    and case source
      when 'evaluation_draft' then evidence is null or char_length(evidence) <= 4000
      when 'screening_draft' then evidence is not null and char_length(evidence) <= 6000
        and recommendation is not null and recommendation in ('', 'ADVANCE', 'HOLD', 'DECLINE')
    end
  )
);

create function rush.scope_assessment_draft()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.source = 'evaluation_draft' then
    select a.application_id, r.id, r.cycle_id into new.application_id, new.round_id, new.cycle_id
    from rush.evaluation_assignments a
    join rush.rounds r on r.id = a.round_id
    where a.id = new.assignment_id
    for key share of a;
  elsif new.source = 'screening_draft' then
    select p.application_id, r.round_id, b.cycle_id into new.application_id, new.round_id, new.cycle_id
    from rush.screening_assignments a
    join rush.screening_packets p on p.id = a.packet_id
    join rush.screening_batches b on b.id = p.batch_id
    join rush.rubrics r on r.id = new.rubric_id
    where a.id = new.assignment_id
    for key share of a;
  else
    return new;
  end if;
  if not found then
    raise exception 'assessment draft assignment or rubric does not exist' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger scope_assessment_draft
before insert or update of source, source_id, assignment_id, rubric_id on rush.assessments
for each row execute function rush.scope_assessment_draft();

create function rush.delete_assignment_assessment_draft()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from rush.assessments where source = tg_argv[0] and source_id = old.id;
  return null;
end;
$$;

create trigger delete_assessment_draft after delete on rush.evaluation_assignments
for each row execute function rush.delete_assignment_assessment_draft('evaluation_draft');
create trigger delete_assessment_draft after delete on rush.screening_assignments
for each row execute function rush.delete_assignment_assessment_draft('screening_draft');

alter table rush.evaluation_drafts rename to evaluation_drafts_before_cutover;
alter table rush.screening_review_drafts rename to screening_review_drafts_before_cutover;

create view rush.evaluation_drafts as
select assignment_id, reviewer_id as evaluator_id, rubric_id, ratings, evidence,
  created_at, updated_at, revision, mutation_id, mutation_payload, confirmed_result
from rush.assessments where source = 'evaluation_draft';
create view rush.screening_review_drafts as
select assignment_id, reviewer_id, rubric_id, ratings, evidence, recommendation,
  created_at, updated_at, revision, mutation_id, mutation_payload, confirmed_result
from rush.assessments where source = 'screening_draft';

alter view rush.evaluation_drafts alter created_at set default now();
alter view rush.evaluation_drafts alter updated_at set default now();
alter view rush.evaluation_drafts alter revision set default gen_random_uuid();
alter view rush.screening_review_drafts alter evidence set default '';
alter view rush.screening_review_drafts alter recommendation set default '';
alter view rush.screening_review_drafts alter created_at set default now();
alter view rush.screening_review_drafts alter updated_at set default now();
alter view rush.screening_review_drafts alter revision set default gen_random_uuid();

create function rush.insert_compatible_assessment_draft()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  draft jsonb := to_jsonb(new);
begin
  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, rubric_id, status, ratings,
    evidence, recommendation, created_at, updated_at, revision, mutation_id, mutation_payload, confirmed_result
  ) values (
    tg_argv[0], new.assignment_id, new.assignment_id,
    coalesce(draft->>'evaluator_id', draft->>'reviewer_id')::uuid, new.rubric_id, 'DRAFT', new.ratings,
    new.evidence, draft->>'recommendation', new.created_at, new.updated_at, new.revision,
    new.mutation_id, new.mutation_payload, new.confirmed_result
  );
  return new;
end;
$$;

create trigger insert_draft instead of insert on rush.evaluation_drafts
for each row execute function rush.insert_compatible_assessment_draft('evaluation_draft');
create trigger insert_draft instead of insert on rush.screening_review_drafts
for each row execute function rush.insert_compatible_assessment_draft('screening_draft');

revoke all on table rush.evaluation_drafts, rush.screening_review_drafts
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on table rush.evaluation_drafts, rush.screening_review_drafts to service_role;
revoke all on function rush.scope_assessment_draft(), rush.delete_assignment_assessment_draft(),
  rush.insert_compatible_assessment_draft() from public, anon, authenticated, service_role;

create or replace view rush.legacy_assessment_rows as
select
  'evaluation'::text source, e.id source_id, e.assignment_id, r.cycle_id, r.id round_id,
  a.application_id, e.evaluator_id reviewer_id, e.rubric_id, e.status, e.version,
  coalesce((
    select jsonb_agg(jsonb_build_object('criterionId', c.criterion_id, 'score', c.score, 'note', c.note) order by c.criterion_id)
    from rush.criterion_ratings c where c.evaluation_id = e.id
  ), '[]'::jsonb) ratings,
  e.evidence, null::text recommendation, null::numeric score, e.session, e.supersedes_id,
  null::uuid revision, null::uuid mutation_id, null::jsonb mutation_payload, null::jsonb confirmed_result,
  e.created_at, e.updated_at, e.submitted_at, e.voided_at
from rush.evaluations e
join rush.evaluation_assignments a on a.id = e.assignment_id
join rush.rounds r on r.id = a.round_id
union all
select
  'evaluation_draft', d.assignment_id, d.assignment_id, r.cycle_id, r.id,
  a.application_id, d.evaluator_id, d.rubric_id, 'DRAFT'::rush.evaluation_status, null,
  d.ratings, d.evidence, null, null, null, null,
  d.revision, d.mutation_id, d.mutation_payload, d.confirmed_result,
  d.created_at, d.updated_at, null, null
from rush.evaluation_drafts d
join rush.evaluation_assignments a on a.id = d.assignment_id
join rush.rounds r on r.id = a.round_id
union all
select
  'screening_review', s.id, s.assignment_id, b.cycle_id, rubric.round_id,
  p.application_id, s.reviewer_id, b.rubric_id,
  (case a.status when 'LOCKED' then 'LOCKED' when 'RECUSED' then 'VOID' else 'SUBMITTED' end)::rush.evaluation_status, 1,
  coalesce((
    select jsonb_agg(jsonb_build_object('criterionId', c.criterion_id, 'score', c.score, 'note', c.note) order by c.criterion_id)
    from rush.screening_ratings c where c.review_id = s.id
  ), '[]'::jsonb),
  s.evidence, s.recommendation, s.score, null, null, null, null, null, null,
  s.submitted_at, greatest(s.submitted_at, a.updated_at), s.submitted_at,
  case when a.status = 'RECUSED' then a.updated_at end
from rush.screening_reviews s
join rush.screening_assignments a on a.id = s.assignment_id
join rush.screening_packets p on p.id = a.packet_id
join rush.screening_batches b on b.id = p.batch_id
join rush.rubrics rubric on rubric.id = b.rubric_id
union all
select
  'screening_draft', d.assignment_id, d.assignment_id, b.cycle_id, rubric.round_id,
  p.application_id, d.reviewer_id, d.rubric_id, 'DRAFT'::rush.evaluation_status, null,
  d.ratings, d.evidence, d.recommendation, null, null, null,
  d.revision, d.mutation_id, d.mutation_payload, d.confirmed_result,
  d.created_at, d.updated_at, null, null
from rush.screening_review_drafts d
join rush.screening_assignments a on a.id = d.assignment_id
join rush.screening_packets p on p.id = a.packet_id
join rush.screening_batches b on b.id = p.batch_id
join rush.rubrics rubric on rubric.id = d.rubric_id;

CREATE OR REPLACE FUNCTION rush.save_evaluation_draft(target_assignment_id text, submitted_ratings jsonb, submitted_evidence text DEFAULT NULL::text) RETURNS timestamp with time zone
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  assignment_row rush.evaluation_assignments%rowtype;
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  expected_count integer;
  saved_at timestamptz;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if jsonb_typeof(submitted_ratings) <> 'array'
     or jsonb_array_length(submitted_ratings) = 0
     or jsonb_array_length(submitted_ratings) > 50
     or octet_length(submitted_ratings::text) > 65536
     or char_length(coalesce(submitted_evidence, '')) > 4000 then
    raise exception 'invalid draft' using errcode = '22023';
  end if;

  select * into assignment_row
  from rush.evaluation_assignments
  where id = target_assignment_id
  for update;
  if assignment_row.id is null or assignment_row.evaluator_id <> actor then
    raise exception 'assignment not found' using errcode = 'P0002';
  end if;

  select * into round_row from rush.rounds where id = assignment_row.round_id;
  if assignment_row.status not in ('ASSIGNED', 'IN_PROGRESS')
     or round_row.status <> 'ACTIVE'
     or (round_row.closes_at is not null and round_row.closes_at < now()) then
    raise exception 'assignment closed' using errcode = '55000';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[]) then
    raise exception 'role revoked' using errcode = '42501';
  end if;
  if exists (
    select 1 from rush.conflict_declarations
    where application_id = assignment_row.application_id and declarer_id = actor
  ) then raise exception 'conflict declared' using errcode = '42501'; end if;

  select r.id into active_rubric_id
  from rush.rubrics r
  where r.round_id = assignment_row.round_id
  order by r.version desc
  limit 1;
  if active_rubric_id is null then raise exception 'rubric missing' using errcode = '55000'; end if;

  select count(*) into expected_count
  from rush.rubric_criteria c
  where c.rubric_id = active_rubric_id;

  if jsonb_array_length(submitted_ratings) <> expected_count
     or (select count(distinct x->>'criterionId') from jsonb_array_elements(submitted_ratings) x) <> expected_count
     or exists (
       select 1
       from jsonb_array_elements(submitted_ratings) x
       where jsonb_typeof(x) <> 'object'
          or not (x ? 'criterionId' and x ? 'score' and x ? 'note')
          or jsonb_typeof(x->'criterionId') <> 'string'
          or jsonb_typeof(x->'score') <> 'string'
          or jsonb_typeof(x->'note') <> 'string'
          or x->>'score' not in ('', '1', '2', '3', '4', '5', 'NO')
          or char_length(x->>'note') > 2000
          or not exists (
            select 1 from rush.rubric_criteria c
            where c.rubric_id = active_rubric_id and c.id = x->>'criterionId'
          )
     ) then raise exception 'invalid draft ratings' using errcode = '22023'; end if;

  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, rubric_id, status,
    ratings, evidence, created_at, updated_at, revision
  ) values (
    'evaluation_draft', target_assignment_id, target_assignment_id, actor, active_rubric_id, 'DRAFT',
    submitted_ratings, nullif(submitted_evidence, ''), now(), now(), gen_random_uuid()
  )
  on conflict (source, source_id) do update
    set reviewer_id = excluded.reviewer_id,
        rubric_id = excluded.rubric_id,
        ratings = excluded.ratings,
        evidence = excluded.evidence,
        updated_at = excluded.updated_at
  returning updated_at into saved_at;

  return saved_at;
end;
$$;

CREATE OR REPLACE FUNCTION rush.save_screening_review_draft(target_assignment_id text, draft_ratings jsonb, draft_evidence text, draft_recommendation text) RETURNS timestamp with time zone
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  target_rubric_id text;
  target_cycle_id text;
  expected integer;
  saved_at timestamptz;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if draft_ratings is null
     or jsonb_typeof(draft_ratings) <> 'array'
     or jsonb_array_length(draft_ratings) = 0
     or jsonb_array_length(draft_ratings) > 50
     or octet_length(draft_ratings::text) > 65536
     or char_length(coalesce(draft_evidence, '')) > 6000
     or coalesce(draft_recommendation, '') not in ('', 'ADVANCE', 'HOLD', 'DECLINE') then
    raise exception 'invalid screening draft' using errcode = '22023';
  end if;

  select b.rubric_id, b.cycle_id into target_rubric_id, target_cycle_id
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  join rush.screening_reviewers sr on sr.batch_id = b.id and sr.reviewer_id = actor and sr.active
  where a.id = target_assignment_id
    and a.reviewer_id = actor
    and a.status = 'ASSIGNED'
    and b.status = 'PUBLISHED'
  for update of a;
  if target_rubric_id is null or not rush.is_eligible_screening_reviewer(target_cycle_id, actor) then
    raise exception 'assignment not found' using errcode = 'P0002';
  end if;

  select count(*) into expected from rush.rubric_criteria c where c.rubric_id = target_rubric_id;
  if jsonb_array_length(draft_ratings) <> expected
     or (select count(distinct x->>'criterionId') from jsonb_array_elements(draft_ratings) x) <> expected
     or exists (
       select 1 from jsonb_array_elements(draft_ratings) x
       where jsonb_typeof(x) <> 'object'
          or not (x ? 'criterionId' and x ? 'score' and x ? 'note')
          or jsonb_typeof(x->'criterionId') <> 'string'
          or jsonb_typeof(x->'score') <> 'string'
          or jsonb_typeof(x->'note') <> 'string'
          or x->>'score' not in ('', '1', '2', '3', '4', '5')
          or char_length(x->>'note') > 2000
          or not exists (
            select 1 from rush.rubric_criteria c
            where c.rubric_id = target_rubric_id and c.id = x->>'criterionId'
          )
     ) then raise exception 'invalid screening draft ratings' using errcode = '22023'; end if;

  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, rubric_id, status,
    ratings, evidence, recommendation, created_at, updated_at, revision
  ) values (
    'screening_draft', target_assignment_id, target_assignment_id, actor, target_rubric_id, 'DRAFT',
    draft_ratings, coalesce(draft_evidence, ''), coalesce(draft_recommendation, ''), now(), now(), gen_random_uuid()
  )
  on conflict (source, source_id) do update
    set reviewer_id = excluded.reviewer_id,
        rubric_id = excluded.rubric_id,
        ratings = excluded.ratings,
        evidence = excluded.evidence,
        recommendation = excluded.recommendation,
        updated_at = excluded.updated_at
  returning updated_at into saved_at;
  return saved_at;
end;
$$;

drop table rush.evaluation_drafts_before_cutover, rush.screening_review_drafts_before_cutover;

commit;
