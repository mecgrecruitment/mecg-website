-- Move the remaining interview evaluations and criterion ratings into the
-- shared assessment store. Run with assessment writes paused outside recruitment.
begin;

lock table rush.evaluations, rush.criterion_ratings, rush.assessments in access exclusive mode;

do $$
begin
  if exists (
    (select * from rush.legacy_assessment_rows where source = 'evaluation'
     except all select * from rush.assessments where source = 'evaluation')
    union all
    (select * from rush.assessments where source = 'evaluation'
     except all select * from rush.legacy_assessment_rows where source = 'evaluation')
  ) then
    raise exception 'interview assessment parity check failed';
  end if;
end;
$$;

-- Preserve the original rating identity, including unobserved (null) scores.
update rush.assessments a
set ratings = (
  select jsonb_agg(jsonb_build_object(
    'id', r.id, 'criterionId', r.criterion_id, 'score', r.score, 'note', r.note
  ) order by r.criterion_id)
  from rush.criterion_ratings r where r.evaluation_id = a.source_id
)
where a.source = 'evaluation' and jsonb_array_length(a.ratings) > 0;

create unique index assessments_interview_version on rush.assessments (assignment_id, version)
  where source = 'evaluation';
create index assessments_supersedes on rush.assessments (source, supersedes_id)
  where supersedes_id is not null;

alter table rush.assessments
  add constraint interview_assessment_shape check (
    source <> 'evaluation' or (
      version is not null and (supersedes_id is null or supersedes_id <> source_id)
      and (evidence is null or char_length(evidence) <= 10000)
      and (session is null or session between 1 and 4)
    )
  ),
  add constraint interview_assessment_supersedes
    foreign key (source, supersedes_id) references rush.assessments (source, source_id);

create function rush.scope_interview_assessment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select r.cycle_id, a.round_id, a.application_id into new.cycle_id, new.round_id, new.application_id
  from rush.evaluation_assignments a
  join rush.rounds r on r.id = a.round_id
  where a.id = new.assignment_id
  for key share of a;
  if not found then
    raise exception 'interview assessment assignment does not exist' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger scope_interview_assessment
before insert or update of assignment_id on rush.assessments
for each row when (new.source = 'evaluation')
execute function rush.scope_interview_assessment();

create trigger clear_interview_draft
after insert or update of status on rush.assessments
for each row when (new.source = 'evaluation')
execute function rush.clear_submitted_evaluation_draft();

create trigger interview_assessment_set_updated_at
before update of source_id, assignment_id, reviewer_id, rubric_id, version, status, evidence,
  submitted_at, supersedes_id, voided_at, created_at, updated_at, session on rush.assessments
for each row when (new.source = 'evaluation')
execute function rush.set_updated_at();

create or replace function rush.delete_assignment_assessment_draft()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from rush.assessments where source = any(tg_argv) and assignment_id = old.id;
  return null;
end;
$$;

alter function rush.delete_assignment_assessment_draft() rename to delete_assignment_assessments;
drop trigger delete_assessment_draft on rush.evaluation_assignments;
create trigger delete_interview_assessments after delete on rush.evaluation_assignments
for each row execute function rush.delete_assignment_assessments('evaluation_draft', 'evaluation');

-- Keep native uniqueness and referential constraints for rating identities.
-- Scores and notes live only in the assessment's ratings.
create table rush.interview_rating_keys (
  id text primary key,
  assessment_source text not null default 'evaluation' check (assessment_source = 'evaluation'),
  assessment_id text not null,
  criterion_id text not null references rush.rubric_criteria (id),
  unique (assessment_id, criterion_id),
  foreign key (assessment_source, assessment_id)
    references rush.assessments (source, source_id) on update cascade on delete cascade
);

create index interview_rating_keys_criterion on rush.interview_rating_keys (criterion_id);
alter table rush.interview_rating_keys enable row level security;
alter table rush.interview_rating_keys force row level security;
revoke all on table rush.interview_rating_keys from public, anon, authenticated, service_role;

insert into rush.interview_rating_keys (id, assessment_id, criterion_id)
select id, evaluation_id, criterion_id from rush.criterion_ratings;

create function rush.sync_interview_rating_keys()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from jsonb_to_recordset(new.ratings) r(score integer, note text)
    where r.score not between 1 and 5 or char_length(r.note) > 4000
  ) then
    raise exception 'invalid interview criterion rating' using errcode = '23514';
  end if;

  delete from rush.interview_rating_keys where assessment_id = new.source_id;
  insert into rush.interview_rating_keys (id, assessment_id, criterion_id)
  select r.id, new.source_id, r."criterionId"
  from jsonb_to_recordset(new.ratings) r(id text, "criterionId" text)
  order by r.id;
  return null;
end;
$$;

create trigger sync_interview_rating_keys
after insert or update of ratings on rush.assessments
for each row when (new.source = 'evaluation')
execute function rush.sync_interview_rating_keys();

alter table rush.evaluations rename to evaluations_before_cutover;
alter table rush.criterion_ratings rename to criterion_ratings_before_cutover;

-- These predicates run as the invoking role. The subqueries retain assignment
-- and round RLS, including the visibility limit on the author's rating rows.
create function rush.can_read_compatibility_evaluation(
  target_assignment_id text, author uuid, assessment_status rush.evaluation_status
) returns boolean
language sql stable security invoker set search_path = ''
as $$
  select pg_has_role(current_user, 'service_role', 'USAGE') or author = (select rush.actor_id()) or (
    assessment_status = 'LOCKED' and exists (
      select 1 from rush.evaluation_assignments a
      join rush.rounds r on r.id = a.round_id
      where a.id = target_assignment_id and rush.peer_scores_released(r.status)
        and r.cycle_id in (select rush.actor_cycles_with_role(array['PANEL', 'OWNER']::rush.member_role[]))
        and not coalesce(a.application_id in (select rush.actor_conflicted_application_ids()), false)
    )
  );
$$;

create function rush.can_read_compatibility_interview_ratings(
  target_assignment_id text, author uuid, assessment_status rush.evaluation_status
) returns boolean
language sql stable security invoker set search_path = ''
as $$
  select pg_has_role(current_user, 'service_role', 'USAGE') or (
    assessment_status = 'LOCKED'
    and rush.can_read_compatibility_evaluation(target_assignment_id, author, assessment_status)
    and exists (
      select 1 from rush.evaluation_assignments a
      join rush.rounds r on r.id = a.round_id
      where a.id = target_assignment_id
        and not exists (
          select 1 from rush.conflict_declarations c
          where c.application_id = a.application_id and c.declarer_id = (select rush.actor_id())
        )
        and (a.evaluator_id = (select rush.actor_id()) or
          r.cycle_id in (select rush.actor_cycles_with_role(array['PANEL', 'OWNER']::rush.member_role[])))
    )
  );
$$;

create view rush.evaluations with (security_barrier = true) as
select source_id as id, assignment_id, reviewer_id as evaluator_id, rubric_id, version, status,
  evidence, submitted_at, supersedes_id, voided_at, created_at, updated_at, session
from rush.assessments
where source = 'evaluation' and rush.can_read_compatibility_evaluation(assignment_id, reviewer_id, status);

create view rush.criterion_ratings with (security_barrier = true) as
select r.id, a.source_id as evaluation_id, r."criterionId" as criterion_id, r.score, r.note
from rush.assessments a
cross join lateral jsonb_to_recordset(a.ratings) r(id text, "criterionId" text, score integer, note text)
where a.source = 'evaluation' and rush.can_read_compatibility_interview_ratings(a.assignment_id, a.reviewer_id, a.status);

-- Retain PostgREST embeds that previously followed the legacy foreign keys.
-- Invoker rights keep both evaluation and rating release checks in force.
create function rush.evaluations(rush.evaluation_assignments)
returns setof rush.evaluations
language sql stable security invoker set search_path = ''
as $$
  select e.* from rush.evaluations e where e.assignment_id = $1.id;
$$;

create function rush.criterion_ratings(rush.evaluations)
returns setof rush.criterion_ratings
language sql stable security invoker set search_path = ''
as $$
  select r.* from rush.criterion_ratings r where r.evaluation_id = $1.id;
$$;

create function rush.profiles(rush.evaluations)
returns setof rush.profiles rows 1
language sql stable security invoker set search_path = ''
as $$
  select p.* from rush.profiles p where p.id = $1.evaluator_id;
$$;

revoke all on function rush.evaluations(rush.evaluation_assignments), rush.criterion_ratings(rush.evaluations),
  rush.profiles(rush.evaluations) from public, anon, authenticated, service_role;
grant execute on function rush.evaluations(rush.evaluation_assignments), rush.criterion_ratings(rush.evaluations),
  rush.profiles(rush.evaluations) to authenticated, service_role;

alter view rush.evaluations alter id set default gen_random_uuid()::text;
alter view rush.evaluations alter version set default 1;
alter view rush.evaluations alter status set default 'DRAFT'::rush.evaluation_status;
alter view rush.evaluations alter created_at set default now();
alter view rush.evaluations alter updated_at set default now();
alter view rush.criterion_ratings alter id set default gen_random_uuid()::text;

create function rush.insert_interview_evaluation_compatibility()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, rubric_id, version, status, evidence,
    submitted_at, supersedes_id, voided_at, created_at, updated_at, session, ratings
  ) values (
    'evaluation', new.id, new.assignment_id, new.evaluator_id, new.rubric_id, new.version, new.status, new.evidence,
    new.submitted_at, new.supersedes_id, new.voided_at, new.created_at, new.updated_at, new.session, '[]'::jsonb
  );
  return new;
end;
$$;

create trigger insert_interview_evaluation instead of insert on rush.evaluations
for each row execute function rush.insert_interview_evaluation_compatibility();

create function rush.write_interview_rating_compatibility()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  previous_evaluation text := case when tg_op <> 'INSERT' then old.evaluation_id end;
  next_evaluation text := case when tg_op <> 'DELETE' then new.evaluation_id end;
begin
  perform 1 from rush.assessments where source = 'evaluation'
    and source_id in (previous_evaluation, next_evaluation) order by source_id for update;

  if tg_op <> 'INSERT' then
    update rush.assessments a set ratings = coalesce((
      select jsonb_agg(entry order by entry->>'criterionId') from jsonb_array_elements(a.ratings) entry
      where entry->>'id' <> old.id
    ), '[]'::jsonb)
    where source = 'evaluation' and source_id = previous_evaluation
      and ratings @> jsonb_build_array(jsonb_build_object(
        'id', old.id, 'criterionId', old.criterion_id, 'score', old.score, 'note', old.note
      ));
    if not found then
      raise exception 'interview rating changed concurrently' using errcode = '40001';
    end if;
  end if;

  if tg_op <> 'DELETE' then
    update rush.assessments a set ratings = (
      select jsonb_agg(entry order by entry->>'criterionId')
      from jsonb_array_elements(a.ratings || jsonb_build_array(jsonb_build_object(
        'id', new.id, 'criterionId', new.criterion_id, 'score', new.score, 'note', new.note
      ))) entry
    )
    where source = 'evaluation' and source_id = next_evaluation;
    if not found then
      raise exception 'rating evaluation does not exist' using errcode = '23503';
    end if;
    return new;
  end if;
  return old;
end;
$$;

create trigger write_interview_rating instead of insert or update or delete on rush.criterion_ratings
for each row execute function rush.write_interview_rating_compatibility();

-- Two live scoring RPCs patch criteria independently. Merge against the
-- locked assessment row and retain existing IDs and untouched notes.
create function rush.merge_interview_ratings(
  target_evaluation_id text, incoming_ratings jsonb, replace_notes boolean
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update rush.assessments a
  set ratings = (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', coalesce(saved.id, gen_random_uuid()::text),
      'criterionId', coalesce(saved."criterionId", incoming."criterionId"),
      'score', case when incoming."criterionId" is not null then incoming.score else saved.score end,
      'note', case when replace_notes and incoming."criterionId" is not null then incoming.note else saved.note end
    ) order by coalesce(saved."criterionId", incoming."criterionId")), '[]'::jsonb)
    from jsonb_to_recordset(a.ratings) saved(id text, "criterionId" text, score integer, note text)
    full join jsonb_to_recordset(incoming_ratings) incoming("criterionId" text, score integer, note text)
      on saved."criterionId" = incoming."criterionId"
  )
  where a.source = 'evaluation' and a.source_id = target_evaluation_id;
  if not found then
    raise exception 'rating evaluation does not exist' using errcode = '23503';
  end if;
end;
$$;

revoke all on table rush.evaluations, rush.criterion_ratings from public, anon, authenticated, service_role;
grant select on table rush.evaluations, rush.criterion_ratings to authenticated;
grant select, insert, update, delete on table rush.evaluations, rush.criterion_ratings to service_role;
revoke all on function rush.scope_interview_assessment(), rush.sync_interview_rating_keys(),
  rush.insert_interview_evaluation_compatibility(), rush.write_interview_rating_compatibility(),
  rush.merge_interview_ratings(text, jsonb, boolean),
  rush.can_read_compatibility_evaluation(text, uuid, rush.evaluation_status),
  rush.can_read_compatibility_interview_ratings(text, uuid, rush.evaluation_status)
  from public, anon, authenticated, service_role;
grant execute on function rush.can_read_compatibility_evaluation(text, uuid, rush.evaluation_status),
  rush.can_read_compatibility_interview_ratings(text, uuid, rush.evaluation_status) to authenticated, service_role;

create or replace view rush.legacy_assessment_rows as
select
  'evaluation'::text source, e.id source_id, e.assignment_id, r.cycle_id, r.id round_id,
  a.application_id, e.evaluator_id reviewer_id, e.rubric_id, e.status, e.version,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'criterionId', c.criterion_id, 'score', c.score, 'note', c.note) order by c.criterion_id)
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

CREATE OR REPLACE FUNCTION rush.require_round_calibration_before_evaluation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.status in ('SUBMITTED','LOCKED') and not exists (
    select 1
    from rush.evaluation_assignments assignment
    join rush.round_calibration_acknowledgements acknowledgement
      on acknowledgement.round_id = assignment.round_id
     and acknowledgement.rubric_id = new.rubric_id
     and acknowledgement.evaluator_id = new.reviewer_id
    where assignment.id = new.assignment_id
      and assignment.evaluator_id = new.reviewer_id
  ) then
    raise exception 'review and acknowledge the active rubric calibration before submitting' using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger require_interview_calibration
before insert on rush.assessments for each row when (new.source = 'evaluation')
execute function rush.require_round_calibration_before_evaluation();

CREATE OR REPLACE FUNCTION rush.submit_evaluation(target_assignment_id text, submitted_ratings jsonb, submitted_evidence text DEFAULT NULL::text) RETURNS TABLE(evaluation_id text, score numeric)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  actor uuid := rush.actor_id();
  assignment_row rush.evaluation_assignments%rowtype;
  round_row rush.rounds%rowtype;
  v_rubric_id text;
  expected_count integer;
  received_count integer;
  minimum_observed integer;
  observed_count integer;
  total_weight numeric;
  observed_weight numeric;
  weighted_score numeric;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if jsonb_typeof(submitted_ratings) <> 'array' then raise exception 'ratings must be an array' using errcode = '22023'; end if;
  select * into assignment_row from rush.evaluation_assignments where id = target_assignment_id for update;
  if assignment_row.id is null or assignment_row.evaluator_id <> actor then raise exception 'assignment not found' using errcode = 'P0002'; end if;
  select * into round_row from rush.rounds where id = assignment_row.round_id for share;
  if assignment_row.status <> 'ASSIGNED' or round_row.status <> 'ACTIVE' or (round_row.closes_at is not null and round_row.closes_at < now()) then
    raise exception 'assignment closed' using errcode = '55000';
  end if;
  if not exists (
    select 1 from rush.applications application
    where application.id = assignment_row.application_id
      and application.cycle_id = round_row.cycle_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
    for share of application
  ) then
    raise exception 'applicant is not eligible for evaluation' using errcode = '22023';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[]) then
    raise exception 'role revoked' using errcode = '42501';
  end if;
  if exists (select 1 from rush.conflict_declarations where application_id = assignment_row.application_id and declarer_id = actor) then
    raise exception 'conflict declared' using errcode = '42501';
  end if;
  if exists (select 1 from rush.evaluations where assignment_id = target_assignment_id and status in ('SUBMITTED','LOCKED')) then
    raise exception 'already submitted' using errcode = '23505';
  end if;
  select id, minimum_observed_criteria into v_rubric_id, minimum_observed
  from rush.rubrics where round_id = round_row.id order by version desc limit 1;
  if v_rubric_id is null then raise exception 'rubric missing' using errcode = '55000'; end if;

  with input as (
    select x->>'criterionId' criterion_id
    from jsonb_array_elements(submitted_ratings) x
  )
  select count(*), count(distinct criterion_id) into received_count, expected_count from input;
  select count(*) into expected_count from rush.rubric_criteria where rubric_id = v_rubric_id;
  if received_count <> expected_count or exists (
    select 1 from jsonb_array_elements(submitted_ratings) x
    where not exists (select 1 from rush.rubric_criteria c where c.rubric_id = v_rubric_id and c.id = x->>'criterionId')
  ) or (select count(distinct x->>'criterionId') from jsonb_array_elements(submitted_ratings) x) <> expected_count then
    raise exception 'every criterion must appear exactly once' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(submitted_ratings) x where x->'score' <> 'null'::jsonb and ((x->>'score') !~ '^[1-5]$')) then
    raise exception 'scores must be 1 through 5 or null' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(submitted_ratings) x where (x->>'score') in ('1','2','5') and trim(coalesce(x->>'note','')) = '') then
    raise exception 'extreme scores require notes' using errcode = '22023';
  end if;
  with input as (
    select x->>'criterionId' criterion_id, nullif(x->>'score','')::integer score_value
    from jsonb_array_elements(submitted_ratings) x
  )
  select sum(c.weight),
    sum(c.weight) filter (where i.score_value is not null),
    count(*) filter (where i.score_value is not null),
    100 * sum(c.weight * ((i.score_value - 1)::numeric / 4)) filter (where i.score_value is not null)
      / nullif(sum(c.weight) filter (where i.score_value is not null), 0)
  into total_weight, observed_weight, observed_count, weighted_score
  from rush.rubric_criteria c join input i on i.criterion_id = c.id where c.rubric_id = v_rubric_id;
  if observed_count < minimum_observed or observed_weight / total_weight < 0.75 or exists (
    select 1 from rush.rubric_criteria c join jsonb_array_elements(submitted_ratings) x on x->>'criterionId' = c.id
    where c.rubric_id = v_rubric_id and c.required and coalesce(x->'score', 'null'::jsonb) = 'null'::jsonb
  ) then raise exception 'required criteria or observation coverage missing' using errcode = '22023'; end if;

  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, rubric_id, status, version,
    evidence, submitted_at, created_at, updated_at, ratings
  )
  select 'evaluation', gen_random_uuid()::text, target_assignment_id, actor, v_rubric_id, 'SUBMITTED', 1,
    left(nullif(trim(submitted_evidence), ''), 4000), now(), now(), now(),
    jsonb_agg(jsonb_build_object(
      'id', gen_random_uuid()::text, 'criterionId', x->>'criterionId',
      'score', nullif(x->>'score', '')::integer, 'note', left(nullif(trim(x->>'note'), ''), 2000)
    ) order by x->>'criterionId')
  from jsonb_array_elements(submitted_ratings) x
  returning source_id into evaluation_id;
  update rush.evaluation_assignments set status = 'SUBMITTED' where id = target_assignment_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (actor, round_row.cycle_id, 'EVALUATION_SUBMITTED', 'Evaluation', evaluation_id);
  score := weighted_score;
  return next;
end;
$_$;

CREATE OR REPLACE FUNCTION rush.rate_group_case_applicant(target_round_id text, target_application_id text, scores jsonb, note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  assignment_row rush.evaluation_assignments%rowtype;
  evaluation_row rush.evaluations%rowtype;
  clean_note text := left(nullif(trim(note), ''), 4000);
  saved_at timestamptz := now();
  scored_count integer;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id for share;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if round_row.kind <> 'GROUP_CASE' then
    raise exception 'not a Group Case round' using errcode = '55000';
  end if;
  if round_row.status <> 'ACTIVE' or (round_row.closes_at is not null and round_row.closes_at < now()) then
    raise exception 'round is not open for grading' using errcode = '55000';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
     or rush.is_active_screening_reviewer(round_row.cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from rush.round_participations participation
    join rush.applications application on application.id = participation.application_id
    where participation.round_id = target_round_id
      and participation.application_id = target_application_id
      and application.cycle_id = round_row.cycle_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
    for share of application
  ) then
    raise exception 'applicant is not in this round' using errcode = '22023';
  end if;
  if exists (
    select 1 from rush.conflict_declarations conflict
    where conflict.declarer_id = actor and conflict.application_id = target_application_id
  ) then raise exception 'conflict declared' using errcode = '42501'; end if;

  select rubric.id into active_rubric_id
  from rush.rubrics rubric
  where rubric.round_id = target_round_id
  order by rubric.version desc
  limit 1;
  if active_rubric_id is null then raise exception 'rubric missing' using errcode = '55000'; end if;

  if scores is null or jsonb_typeof(scores) <> 'object' then
    raise exception 'scores must be an object of criterionId to score' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(scores) entry
    where not exists (
      select 1 from rush.rubric_criteria criterion
      where criterion.rubric_id = active_rubric_id and criterion.id = entry.key
    )
  ) then
    raise exception 'unknown criterion' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(scores) entry
    where entry.value <> 'null'::jsonb and (jsonb_typeof(entry.value) <> 'number' or (entry.value#>>'{}') !~ '^[1-5]$')
  ) then
    raise exception 'scores must be 1 through 5 or null' using errcode = '22023';
  end if;
  select count(*) into scored_count from jsonb_each(scores) entry where entry.value <> 'null'::jsonb;
  -- Clearing the last star on an applicant already graded is a valid save;
  -- an empty first save is not.
  if scored_count = 0 and clean_note is null and not exists (
    select 1
    from rush.evaluations evaluation
    join rush.evaluation_assignments assignment on assignment.id = evaluation.assignment_id
    where assignment.round_id = target_round_id
      and assignment.application_id = target_application_id
      and assignment.evaluator_id = actor
      and evaluation.voided_at is null
  ) then
    raise exception 'pick at least one star' using errcode = '22023';
  end if;

  -- Saving a rating is the acknowledgement; the evaluations trigger insists on one.
  insert into rush.round_calibration_acknowledgements (round_id, rubric_id, evaluator_id)
  values (target_round_id, active_rubric_id, actor)
  on conflict (round_id, rubric_id, evaluator_id) do nothing;

  insert into rush.evaluation_assignments (round_id, application_id, evaluator_id)
  values (target_round_id, target_application_id, actor)
  on conflict (round_id, application_id, evaluator_id) do nothing;
  select * into assignment_row
  from rush.evaluation_assignments assignment
  where assignment.round_id = target_round_id
    and assignment.application_id = target_application_id
    and assignment.evaluator_id = actor
  for update;
  if assignment_row.status = 'LOCKED' then
    raise exception 'round is frozen' using errcode = '55000';
  end if;

  select * into evaluation_row
  from rush.evaluations evaluation
  where evaluation.assignment_id = assignment_row.id
    and evaluation.voided_at is null
  order by evaluation.version desc
  limit 1
  for update;
  if evaluation_row.id is null then
    insert into rush.evaluations (assignment_id, evaluator_id, rubric_id, version, status, evidence, submitted_at)
    values (
      assignment_row.id,
      actor,
      active_rubric_id,
      (select coalesce(max(version), 0) + 1 from rush.evaluations where assignment_id = assignment_row.id),
      'SUBMITTED',
      clean_note,
      saved_at
    )
    returning * into evaluation_row;
  elsif evaluation_row.status in ('DRAFT', 'SUBMITTED') then
    update rush.evaluations evaluation
    set status = 'SUBMITTED',
        evidence = clean_note,
        submitted_at = coalesce(evaluation.submitted_at, saved_at),
        updated_at = saved_at
    where evaluation.id = evaluation_row.id
    returning * into evaluation_row;
  else
    raise exception 'round is frozen' using errcode = '55000';
  end if;

  perform rush.merge_interview_ratings(evaluation_row.id, (
    select jsonb_agg(jsonb_build_object(
      'criterionId', entry.key, 'score', nullif(entry.value#>>'{}', 'null')::integer
    ))
    from jsonb_each(scores) entry
  ), false);

  update rush.evaluation_assignments
  set status = 'SUBMITTED'
  where id = assignment_row.id and status <> 'SUBMITTED';

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, round_row.cycle_id, 'GROUP_CASE_RATED', 'Application', target_application_id,
          jsonb_build_object('roundId', target_round_id, 'scored', scored_count, 'hasNote', clean_note is not null));

  return jsonb_build_object(
    'applicationId', target_application_id,
    'scores', coalesce((
      select jsonb_object_agg(rating.criterion_id, rating.score)
      from rush.criterion_ratings rating
      where rating.evaluation_id = evaluation_row.id
    ), '{}'::jsonb),
    'note', coalesce(clean_note, ''),
    'savedAt', evaluation_row.updated_at,
    'quality', (select jsonb_build_object(
      'valid', quality.valid, 'coverage', quality.coverage,
      'observedCount', quality.observed_count, 'criteriaCount', quality.criteria_count,
      'minimumObserved', quality.minimum_observed, 'missingRequired', to_jsonb(quality.missing_required)
    ) from rush.evaluation_observation_quality(evaluation_row.id) quality)
  );
end;
$_$;

CREATE OR REPLACE FUNCTION rush.rate_speed_dating_applicant(target_round_id text, target_application_id text, target_session integer, score integer, note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  active_criterion_id text;
  assignment_row rush.evaluation_assignments%rowtype;
  evaluation_row rush.evaluations%rowtype;
  clean_score integer := score;
  clean_note text := nullif(trim(note), '');
  saved_at timestamptz := now();
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id for share;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if round_row.kind <> 'SPEED_DATING' then
    raise exception 'not a Speed Dating round' using errcode = '55000';
  end if;
  if round_row.status <> 'ACTIVE' or (round_row.closes_at is not null and round_row.closes_at < now()) then
    raise exception 'round is not open for grading' using errcode = '55000';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
     or rush.is_active_screening_reviewer(round_row.cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from rush.round_participations participation
    join rush.applications application on application.id = participation.application_id
    where participation.round_id = target_round_id
      and participation.application_id = target_application_id
      and application.cycle_id = round_row.cycle_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
    for share of application
  ) then
    raise exception 'applicant is not in this round' using errcode = '22023';
  end if;
  if exists (
    select 1 from rush.conflict_declarations conflict
    where conflict.declarer_id = actor and conflict.application_id = target_application_id
  ) then raise exception 'conflict declared' using errcode = '42501'; end if;
  if target_session is null or target_session not between 1 and 4 then
    raise exception 'session must be between 1 and 4' using errcode = '22023';
  end if;
  if clean_score is null or clean_score not between 1 and 5 then
    raise exception 'score must be 1 to 5' using errcode = '22023';
  end if;
  if char_length(clean_note) > 2000 then
    raise exception 'note must be 2000 characters or fewer' using errcode = '22023';
  end if;

  select rubric.id into active_rubric_id
  from rush.rubrics rubric
  where rubric.round_id = target_round_id
  order by rubric.version desc
  limit 1;
  select criterion.id into active_criterion_id
  from rush.rubric_criteria criterion
  where criterion.rubric_id = active_rubric_id
    and criterion.required
    and criterion.weight = 100
    and (select count(*) from rush.rubric_criteria where rubric_id = active_rubric_id) = 1;
  if active_criterion_id is null then
    raise exception 'Speed Dating rubric is not ready' using errcode = '55000';
  end if;

  -- Saving a rating is the acknowledgement; the evaluations trigger insists on one.
  insert into rush.round_calibration_acknowledgements (round_id, rubric_id, evaluator_id)
  values (target_round_id, active_rubric_id, actor)
  on conflict (round_id, rubric_id, evaluator_id) do nothing;

  insert into rush.evaluation_assignments (round_id, application_id, evaluator_id)
  values (target_round_id, target_application_id, actor)
  on conflict (round_id, application_id, evaluator_id) do nothing;
  select * into assignment_row
  from rush.evaluation_assignments assignment
  where assignment.round_id = target_round_id
    and assignment.application_id = target_application_id
    and assignment.evaluator_id = actor
  for update;
  if assignment_row.status = 'LOCKED' then
    raise exception 'round is frozen' using errcode = '55000';
  end if;

  select * into evaluation_row
  from rush.evaluations evaluation
  where evaluation.assignment_id = assignment_row.id
    and evaluation.voided_at is null
  order by evaluation.version desc
  limit 1
  for update;
  if evaluation_row.id is null then
    insert into rush.evaluations (assignment_id, evaluator_id, rubric_id, version, status, submitted_at, session)
    values (
      assignment_row.id,
      actor,
      active_rubric_id,
      (select coalesce(max(version), 0) + 1 from rush.evaluations where assignment_id = assignment_row.id),
      'SUBMITTED',
      saved_at,
      target_session
    )
    returning * into evaluation_row;
  elsif evaluation_row.status in ('DRAFT', 'SUBMITTED') then
    update rush.evaluations evaluation
    set session = target_session,
        status = 'SUBMITTED',
        submitted_at = coalesce(evaluation.submitted_at, saved_at),
        updated_at = saved_at
    where evaluation.id = evaluation_row.id
    returning * into evaluation_row;
  else
    raise exception 'round is frozen' using errcode = '55000';
  end if;

  perform rush.merge_interview_ratings(evaluation_row.id, jsonb_build_array(jsonb_build_object(
    'criterionId', active_criterion_id, 'score', clean_score, 'note', clean_note
  )), true);

  update rush.evaluation_assignments
  set status = 'SUBMITTED'
  where id = assignment_row.id and status <> 'SUBMITTED';

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, round_row.cycle_id, 'SPEED_DATING_RATED', 'Application', target_application_id,
          jsonb_build_object('roundId', target_round_id, 'session', target_session,
                             'score', clean_score, 'hasNote', clean_note is not null));

  return jsonb_build_object(
    'applicationId', target_application_id,
    'score', clean_score,
    'note', coalesce(clean_note, ''),
    'session', target_session,
    'savedAt', evaluation_row.updated_at
  );
end;
$$;

drop table rush.criterion_ratings_before_cutover, rush.evaluations_before_cutover;
drop function rush.sync_legacy_assessment(), rush.refresh_assessment_record(text, text);

commit;
