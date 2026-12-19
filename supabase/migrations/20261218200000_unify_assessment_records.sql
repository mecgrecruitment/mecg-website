-- Cut over assessment reads outside active recruitment. Hold the legacy write
-- tables through backfill and trigger installation so there is no gap in capture.
begin;

lock table rush.evaluations, rush.criterion_ratings, rush.evaluation_drafts,
  rush.screening_assignments, rush.screening_reviews, rush.screening_ratings,
  rush.screening_review_drafts in share row exclusive mode;

create table rush.assessments (
  source text not null check (source in ('evaluation', 'evaluation_draft', 'screening_review', 'screening_draft')),
  source_id text not null,
  assignment_id text not null,
  cycle_id text not null references rush.rush_cycles(id) on delete cascade,
  round_id text not null references rush.rounds(id) on delete cascade,
  application_id text not null references rush.applications(id) on delete cascade,
  reviewer_id uuid not null references rush.profiles(id),
  rubric_id text not null references rush.rubrics(id),
  status rush.evaluation_status not null,
  version integer check (version > 0),
  ratings jsonb not null check (jsonb_typeof(ratings) = 'array'),
  evidence text,
  recommendation text,
  score numeric,
  session integer,
  supersedes_id text,
  revision uuid,
  mutation_id uuid,
  mutation_payload jsonb,
  confirmed_result jsonb,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  submitted_at timestamptz,
  voided_at timestamptz,
  primary key (source, source_id)
);

create index assessments_by_reviewer_cycle on rush.assessments (reviewer_id, cycle_id, status);
create index assessments_by_round_application on rush.assessments (round_id, application_id, status);
create index assessments_by_assignment on rush.assessments (source, assignment_id, version);
alter table rush.assessments enable row level security;
alter table rush.assessments force row level security;
revoke all on table rush.assessments from public, anon, authenticated, service_role;
grant select on table rush.assessments to service_role;

-- The compatibility projection also serves as a backfill and parity reference.
-- Keep raw draft ratings exactly as recorded, including blank and null values.
create view rush.legacy_assessment_rows as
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

revoke all on table rush.legacy_assessment_rows from public, anon, authenticated, service_role;
grant select on table rush.legacy_assessment_rows to service_role;

insert into rush.assessments
select * from rush.legacy_assessment_rows;

create function rush.refresh_assessment_record(p_source text, p_id text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  -- A change to a rating in another transaction may be waiting to refresh
  -- this same version. Take the row lock before reading the source snapshot.
  perform 1 from rush.assessments where source = p_source and source_id = p_id for update;

  insert into rush.assessments
  select * from rush.legacy_assessment_rows where source = p_source and source_id = p_id
  on conflict (source, source_id) do update
  set (assignment_id, cycle_id, round_id, application_id, reviewer_id, rubric_id, status, version,
       ratings, evidence, recommendation, score, session, supersedes_id, revision, mutation_id,
       mutation_payload, confirmed_result, created_at, updated_at, submitted_at, voided_at)
    = (excluded.assignment_id, excluded.cycle_id, excluded.round_id, excluded.application_id,
       excluded.reviewer_id, excluded.rubric_id, excluded.status, excluded.version, excluded.ratings,
       excluded.evidence, excluded.recommendation, excluded.score, excluded.session, excluded.supersedes_id,
       excluded.revision, excluded.mutation_id, excluded.mutation_payload, excluded.confirmed_result,
       excluded.created_at, excluded.updated_at, excluded.submitted_at, excluded.voided_at);

  if not found then
    delete from rush.assessments where source = p_source and source_id = p_id;
  end if;
end;
$$;

create function rush.sync_legacy_assessment()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  old_id text;
  new_id text;
begin
  if tg_op <> 'INSERT' then old_id := to_jsonb(old) ->> tg_argv[1]; end if;
  if tg_op <> 'DELETE' then new_id := to_jsonb(new) ->> tg_argv[1]; end if;

  if new_id is not null then
    perform rush.refresh_assessment_record(tg_argv[0], new_id);
  end if;
  if old_id is not null and old_id is distinct from new_id then
    perform rush.refresh_assessment_record(tg_argv[0], old_id);
  end if;
  return null;
end;
$$;

create function rush.sync_screening_assessment_state()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  review_id text;
begin
  select id into review_id from rush.screening_reviews where assignment_id = new.id;
  if found then perform rush.refresh_assessment_record('screening_review', review_id); end if;
  return null;
end;
$$;

revoke all on function rush.refresh_assessment_record(text, text), rush.sync_legacy_assessment(),
  rush.sync_screening_assessment_state() from public, anon, authenticated, service_role;

create trigger sync_assessment after insert or update or delete on rush.evaluations
for each row execute function rush.sync_legacy_assessment('evaluation', 'id');
create trigger sync_assessment after insert or update or delete on rush.criterion_ratings
for each row execute function rush.sync_legacy_assessment('evaluation', 'evaluation_id');
create trigger sync_assessment after insert or update or delete on rush.evaluation_drafts
for each row execute function rush.sync_legacy_assessment('evaluation_draft', 'assignment_id');
create trigger sync_assessment after insert or update or delete on rush.screening_reviews
for each row execute function rush.sync_legacy_assessment('screening_review', 'id');
create trigger sync_assessment after insert or update or delete on rush.screening_ratings
for each row execute function rush.sync_legacy_assessment('screening_review', 'review_id');
create trigger sync_assessment after insert or update or delete on rush.screening_review_drafts
for each row execute function rush.sync_legacy_assessment('screening_draft', 'assignment_id');
create trigger sync_screening_assessment_state after update of status, updated_at on rush.screening_assignments
for each row execute function rush.sync_screening_assessment_state();

-- Grade readiness and coverage now use the canonical version. Legacy entry
-- points still lock, save, and submit with their original revision contracts.
create or replace function rush.evaluation_observation_quality(target_evaluation_id text)
returns table (coverage numeric, observed_count integer, criteria_count integer,
  minimum_observed integer, missing_required text[], valid boolean, weighted numeric)
language sql stable security definer set search_path = ''
as $$
  with evidence as (
    select rubric.minimum_observed_criteria,
      count(criterion.id)::integer criteria_count,
      count(rating.score)::integer observed_count,
      coalesce((sum(criterion.weight) filter (where rating.score is not null))::numeric
        / nullif(sum(criterion.weight), 0), 0) coverage,
      coalesce(array_agg(criterion.name order by criterion.position, criterion.id)
        filter (where criterion.required and rating.score is null), '{}'::text[]) missing_required,
      8 * sum(criterion.weight * rating.score)::numeric
        / nullif(sum(criterion.weight) filter (where rating.score is not null), 0) weighted
    from rush.assessments evaluation
    join rush.rubrics rubric on rubric.id = evaluation.rubric_id
    left join rush.rubric_criteria criterion on criterion.rubric_id = rubric.id
    left join lateral jsonb_to_recordset(evaluation.ratings) rating("criterionId" text, score integer)
      on rating."criterionId" = criterion.id
    where evaluation.source = 'evaluation' and evaluation.source_id = target_evaluation_id
    group by rubric.minimum_observed_criteria
  )
  select evidence.coverage, evidence.observed_count, evidence.criteria_count,
    evidence.minimum_observed_criteria, evidence.missing_required,
    evidence.coverage >= 0.75 and evidence.observed_count >= evidence.minimum_observed_criteria
      and cardinality(evidence.missing_required) = 0 valid,
    case when evidence.coverage >= 0.75 and evidence.observed_count >= evidence.minimum_observed_criteria
      and cardinality(evidence.missing_required) = 0 then evidence.weighted end weighted
  from evidence;
$$;

-- Scope and return values of existing RPCs are preserved during the read cutover.
CREATE OR REPLACE FUNCTION rush.get_evaluation_draft(target_assignment_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  assignment_row rush.evaluation_assignments%rowtype;
  active_rubric_id text;
  draft_row rush.assessments%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  select * into assignment_row
  from rush.evaluation_assignments
  where id = target_assignment_id and evaluator_id = actor;
  if assignment_row.id is null then raise exception 'assignment not found' using errcode = 'P0002'; end if;
  if assignment_row.status not in ('ASSIGNED', 'IN_PROGRESS') then return null; end if;

  select r.id into active_rubric_id
  from rush.rubrics r
  where r.round_id = assignment_row.round_id
  order by r.version desc
  limit 1;
  if active_rubric_id is null then return null; end if;

  select * into draft_row
  from rush.assessments d
  where d.source = 'evaluation_draft' and d.source_id = target_assignment_id
    and d.reviewer_id = actor
    and d.rubric_id = active_rubric_id;

  if draft_row.assignment_id is null then return null; end if;
  return jsonb_build_object(
    'ratings', draft_row.ratings,
    'evidence', coalesce(draft_row.evidence, ''),
    'updatedAt', draft_row.updated_at
  );
end;
$$;

CREATE OR REPLACE FUNCTION rush.evaluation_draft_snapshot(target_assignment_id text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select jsonb_build_object('assignmentId',target_assignment_id,
    'revision',(select revision from rush.assessments where source='evaluation_draft' and source_id=target_assignment_id and reviewer_id=rush.actor_id()),
    'draft',rush.get_evaluation_draft(target_assignment_id));
$$;

CREATE OR REPLACE FUNCTION rush.get_screening_review_draft(target_assignment_id text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  draft rush.assessments%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select d.* into draft
  from rush.assessments d
  join rush.screening_assignments a on a.id = d.assignment_id
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  join rush.screening_reviewers sr on sr.batch_id = b.id and sr.reviewer_id = actor and sr.active
  where d.source = 'screening_draft' and d.source_id = target_assignment_id
    and d.reviewer_id = actor
    and a.reviewer_id = actor
    and a.status = 'ASSIGNED'
    and b.status = 'PUBLISHED'
    and d.rubric_id = b.rubric_id
    and rush.is_eligible_screening_reviewer(b.cycle_id, actor);
  if draft.assignment_id is null then return null; end if;
  return jsonb_build_object(
    'ratings', draft.ratings,
    'evidence', draft.evidence,
    'recommendation', draft.recommendation,
    'updatedAt', draft.updated_at
  );
end;
$$;

CREATE OR REPLACE FUNCTION rush.round_close_summary(target_round_id text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  result jsonb;
begin
  if rush.actor_id() is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null or not rush.has_cycle_role(round_row.cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Screening has a separate three-review batch/freeze contract. Do not present
  -- two interview evaluations as screening readiness or infer a fake cohort.
  if round_row.kind = 'APPLICATION_SCREEN' then
    raise exception 'use screening batch coverage' using errcode = '55000';
  end if;
  select rubric.id into active_rubric_id from rush.rubrics rubric
    where rubric.round_id = target_round_id order by rubric.version desc limit 1;

  with cohort as (
    select application.id
    from rush.applications application
    where application.cycle_id = round_row.cycle_id
      and application.status not in ('DRAFT','WITHDRAWN')
      and (exists (
        select 1 from rush.round_participations participation
        where participation.round_id = target_round_id and participation.application_id = application.id
      ) or exists (
        select 1 from rush.evaluation_assignments assignment
        where assignment.round_id = target_round_id and assignment.application_id = application.id
      ))
  ), assigned as (
    select assignment.* from rush.evaluation_assignments assignment
    join cohort on cohort.id = assignment.application_id
    where assignment.round_id = target_round_id
  ), submitted as (
    select assignment.application_id, assignment.evaluator_id, evaluation.id,
      evaluation.rubric_id
    from assigned assignment
    join lateral (
      select observation.source_id as id, observation.status, observation.rubric_id
      from rush.assessments observation
      where observation.source = 'evaluation' and observation.assignment_id = assignment.id and observation.voided_at is null
      order by observation.version desc limit 1
    ) evaluation on evaluation.status in ('SUBMITTED','LOCKED')
  ), valid as (
    select distinct submitted.application_id, submitted.evaluator_id
    from submitted
    cross join lateral rush.evaluation_observation_quality(submitted.id) quality
    where quality.valid and submitted.rubric_id = active_rubric_id
      and not exists (
        select 1 from rush.conflict_declarations conflict
        where conflict.application_id = submitted.application_id
          and conflict.declarer_id = submitted.evaluator_id
      )
  ), coverage as (
    select cohort.id, count(valid.evaluator_id) >= 2 ready
    from cohort left join valid on valid.application_id = cohort.id
    group by cohort.id
  )
  select jsonb_build_object(
    'roundId', round_row.id,
    'roundStatus', round_row.status::text,
    'checkedAt', statement_timestamp(),
    'applicants', (select count(*) from coverage),
    'applicantsReady', (select count(*) from coverage where ready),
    'applicantsIncomplete', (select count(*) from coverage where not ready),
    'submittedEvaluations', (select count(*) from submitted),
    'validEvaluations', (select count(*) from valid),
    -- Conflict/recusal policy must not hide actual unfinished records. A declared
    -- conflict excludes merit validity, but an open record still closes at freeze.
    'openAssignments', (select count(*) from assigned where status in ('ASSIGNED','IN_PROGRESS'))
  ) into result;
  return result;
end;
$$;

CREATE OR REPLACE FUNCTION rush.decision_evidence_rounds(target_application_id text) RETURNS TABLE(round_id text, round_name text, kind text, status text, valid_locked_evaluations integer, missing_required_criteria text[])
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select r.id, r.name, r.kind::text, r.status::text,
    count(distinct evidence.evaluator_id) filter (where evidence.valid)::integer,
    coalesce(array_agg(distinct evidence.missing_name order by evidence.missing_name)
      filter (where evidence.missing_name is not null), '{}'::text[])
  from rush.applications a
  join rush.rounds r on r.cycle_id = a.cycle_id and r.weight > 0
  left join lateral (
    select ea.evaluator_id, quality.valid, missing.name missing_name
    from rush.evaluation_assignments ea
    join lateral (
      select evaluation.source_id as id, evaluation.rubric_id, evaluation.status
      from rush.assessments evaluation
      where evaluation.source = 'evaluation' and evaluation.assignment_id = ea.id and evaluation.voided_at is null
      order by evaluation.version desc limit 1
    ) e on true
    join rush.rubrics rubric on rubric.id = e.rubric_id and rubric.round_id = r.id
      and rubric.id = (select active.id from rush.rubrics active where active.round_id = r.id order by active.version desc limit 1)
    cross join lateral rush.evaluation_observation_quality(e.id) quality
    left join lateral unnest(quality.missing_required) missing(name) on true
    where ea.round_id = r.id and ea.application_id = a.id and e.status = 'LOCKED'
      and not exists (select 1 from rush.conflict_declarations conflict
        where conflict.application_id = a.id and conflict.declarer_id = ea.evaluator_id)
  ) evidence on true
  where a.id = target_application_id
  group by r.id, r.name, r.kind, r.status;
$$;

commit;
