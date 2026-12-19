-- Preserve the submitted review and rating interfaces while removing their
-- separate stores. Apply outside active recruitment.
begin;

lock table rush.screening_reviews, rush.screening_ratings, rush.assessments in access exclusive mode;

do $$
begin
  if exists (
    (select * from rush.legacy_assessment_rows where source = 'screening_review'
     except all select * from rush.assessments where source = 'screening_review')
    union all
    (select * from rush.assessments where source = 'screening_review'
     except all select * from rush.legacy_assessment_rows where source = 'screening_review')
  ) then
    raise exception 'submitted screening assessment parity check failed';
  end if;
end;
$$;

create unique index assessments_one_screening_review_per_assignment
  on rush.assessments (assignment_id) where source = 'screening_review';

alter table rush.assessments add constraint screening_assessment_shape check (
  source <> 'screening_review' or (
    evidence is not null and char_length(trim(evidence)) between 20 and 6000
    and recommendation is not null and recommendation in ('ADVANCE', 'HOLD', 'DECLINE')
    and score is not null and score between 0 and 100
    and submitted_at is not null and version is not distinct from 1
    and status in ('SUBMITTED', 'LOCKED', 'VOID')
  )
);

create function rush.scope_screening_assessment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select b.cycle_id, r.round_id, p.application_id, b.rubric_id,
    (case a.status when 'LOCKED' then 'LOCKED' when 'RECUSED' then 'VOID' else 'SUBMITTED' end)::rush.evaluation_status,
    greatest(new.submitted_at, a.updated_at),
    case when a.status = 'RECUSED' then a.updated_at end
  into new.cycle_id, new.round_id, new.application_id, new.rubric_id,
    new.status, new.updated_at, new.voided_at
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  join rush.rubrics r on r.id = b.rubric_id
  where a.id = new.assignment_id
  for key share of a;
  if not found then
    raise exception 'screening assessment assignment does not exist' using errcode = '23503';
  end if;
  new.created_at := new.submitted_at;
  return new;
end;
$$;

create trigger scope_screening_assessment
before insert or update of assignment_id, submitted_at on rush.assessments
for each row when (new.source = 'screening_review')
execute function rush.scope_screening_assessment();

create function rush.validate_screening_assessment_ratings()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  previous_ratings jsonb := case when tg_op = 'UPDATE' then old.ratings else '[]'::jsonb end;
  rating record;
begin
  if (select count(distinct entry->>'criterionId') from jsonb_array_elements(new.ratings) entry)
       <> jsonb_array_length(new.ratings) then
    raise exception 'screening criterion ratings must be unique' using errcode = '23505';
  end if;

  -- The old extreme-score constraint was NOT VALID. Preserve unchanged
  -- historical ratings and enforce the same rule for any new rating.
  for rating in
    select entry."criterionId" as criterion_id, entry.score, entry.note
    from jsonb_to_recordset(new.ratings) entry("criterionId" text, score integer, note text)
    where not previous_ratings @> jsonb_build_array(
      jsonb_build_object('criterionId', entry."criterionId", 'score', entry.score, 'note', entry.note)
    )
    order by entry."criterionId"
  loop
    if rating.score is null then
      raise exception 'screening rating requires a score' using errcode = '23502';
    end if;
    if rating.score not between 1 and 5 or char_length(rating.note) > 2000 then
      raise exception 'invalid screening rating' using errcode = '23514';
    end if;
    if rating.score in (1, 5) and nullif(trim(coalesce(rating.note, '')), '') is null then
      raise exception 'screening ratings of 1 or 5 require a note'
        using errcode = '23514', constraint = 'screening_ratings_extreme_score_note_check';
    end if;
    perform 1 from rush.rubric_criteria where id = rating.criterion_id for key share;
    if not found then
      raise exception 'screening rating criterion does not exist' using errcode = '23503';
    end if;
  end loop;
  return new;
end;
$$;

create trigger validate_screening_assessment_ratings
before insert or update of ratings on rush.assessments
for each row when (new.source = 'screening_review')
execute function rush.validate_screening_assessment_ratings();

create function rush.protect_screening_assessment_criterion()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.id = old.id then return new; end if;
  if exists (
    select 1 from rush.assessments where source = 'screening_review'
      and ratings @> jsonb_build_array(jsonb_build_object('criterionId', old.id))
  ) then
    raise exception 'criterion is referenced by a screening rating' using errcode = '23503';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create index assessments_screening_ratings on rush.assessments
  using gin (ratings jsonb_path_ops) where source = 'screening_review';
create trigger protect_screening_assessment_criterion before delete or update of id on rush.rubric_criteria
for each row execute function rush.protect_screening_assessment_criterion();

create or replace function rush.sync_screening_assessment_state()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from rush.assessments where source = 'screening_review' and assignment_id = old.id;
  else
    update rush.assessments
    set status = (case new.status when 'LOCKED' then 'LOCKED' when 'RECUSED' then 'VOID' else 'SUBMITTED' end)::rush.evaluation_status,
        updated_at = greatest(submitted_at, new.updated_at),
        voided_at = case when new.status = 'RECUSED' then new.updated_at end
    where source = 'screening_review' and assignment_id = new.id;
  end if;
  return null;
end;
$$;

create trigger delete_screening_assessment after delete on rush.screening_assignments
for each row execute function rush.sync_screening_assessment_state();

create trigger screening_assessment_clear_draft after insert on rush.assessments
for each row when (new.source = 'screening_review')
execute function rush.clear_screening_review_draft();

alter table rush.screening_reviews rename to screening_reviews_before_cutover;
alter table rush.screening_ratings rename to screening_ratings_before_cutover;

-- The old tables granted SELECT to authenticated but had no SELECT policy.
-- Preserve empty direct reads. Guarded screening RPCs still run as their owner.
create view rush.screening_reviews with (security_barrier = true) as
select source_id as id, assignment_id, reviewer_id, recommendation, evidence, score, submitted_at
from rush.assessments
where source = 'screening_review' and pg_has_role(current_user, 'service_role', 'USAGE');

create view rush.screening_ratings with (security_barrier = true) as
select a.source_id as review_id, r."criterionId" as criterion_id, r.score, r.note
from rush.assessments a
cross join lateral jsonb_to_recordset(a.ratings) r("criterionId" text, score integer, note text)
where a.source = 'screening_review' and pg_has_role(current_user, 'service_role', 'USAGE');

alter view rush.screening_reviews alter id set default gen_random_uuid()::text;
alter view rush.screening_reviews alter submitted_at set default now();

create function rush.insert_screening_review_compatibility()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, version, ratings,
    recommendation, evidence, score, submitted_at
  ) values (
    'screening_review', new.id, new.assignment_id, new.reviewer_id, 1, '[]'::jsonb,
    new.recommendation, new.evidence, new.score, new.submitted_at
  );
  return new;
end;
$$;

create trigger insert_review instead of insert on rush.screening_reviews
for each row execute function rush.insert_screening_review_compatibility();

create function rush.write_screening_rating_compatibility()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  previous_review text := case when tg_op <> 'INSERT' then old.review_id end;
  next_review text := case when tg_op <> 'DELETE' then new.review_id end;
begin
  perform 1 from rush.assessments where source = 'screening_review'
    and source_id in (previous_review, next_review) order by source_id for update;

  if tg_op <> 'INSERT' then
    update rush.assessments a set ratings = coalesce((
      select jsonb_agg(entry order by entry->>'criterionId') from jsonb_array_elements(a.ratings) entry
      where entry->>'criterionId' <> old.criterion_id
    ), '[]'::jsonb)
    where source = 'screening_review' and source_id = previous_review
      and ratings @> jsonb_build_array(jsonb_build_object('criterionId', old.criterion_id, 'score', old.score, 'note', old.note));
    if not found then
      raise exception 'screening rating changed concurrently' using errcode = '40001';
    end if;
  end if;

  if tg_op <> 'DELETE' then
    update rush.assessments a set ratings = (
      select jsonb_agg(entry order by entry->>'criterionId')
      from jsonb_array_elements(a.ratings || jsonb_build_array(
        jsonb_build_object('criterionId', new.criterion_id, 'score', new.score, 'note', new.note)
      )) entry
    )
    where source = 'screening_review' and source_id = next_review;
    if not found then
      raise exception 'screening rating review does not exist' using errcode = '23503';
    end if;
    return new;
  end if;
  return old;
end;
$$;

create trigger write_rating instead of insert or update or delete on rush.screening_ratings
for each row execute function rush.write_screening_rating_compatibility();

revoke all on table rush.screening_reviews, rush.screening_ratings from public, anon, authenticated, service_role;
grant select on table rush.screening_reviews, rush.screening_ratings to authenticated;
grant select, insert, update, delete on table rush.screening_reviews, rush.screening_ratings to service_role;
revoke all on function rush.scope_screening_assessment(), rush.validate_screening_assessment_ratings(),
  rush.protect_screening_assessment_criterion(), rush.insert_screening_review_compatibility(),
  rush.write_screening_rating_compatibility() from public, anon, authenticated, service_role;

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

CREATE OR REPLACE FUNCTION rush.submit_screening_review(target_assignment_id text, ratings jsonb, review_evidence text, review_recommendation text) RETURNS numeric
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare actor uuid:=rush.actor_id(); v_rubric_id text; v_review_id text; expected integer; weighted numeric; target_cycle text;
begin
  select b.rubric_id,b.cycle_id into v_rubric_id,target_cycle from rush.screening_assignments a join rush.screening_packets p on p.id=a.packet_id join rush.screening_batches b on b.id=p.batch_id
  join rush.screening_reviewers sr on sr.batch_id=b.id and sr.reviewer_id=a.reviewer_id and sr.active
  where a.id=target_assignment_id and a.reviewer_id=actor and a.status='ASSIGNED' and b.status='PUBLISHED'
    and rush.is_eligible_screening_reviewer(b.cycle_id,actor) for update of a;
  if v_rubric_id is null then raise exception 'assignment not found' using errcode='P0002'; end if;
  if review_recommendation not in ('ADVANCE','HOLD','DECLINE') or char_length(trim(review_evidence)) not between 20 and 6000 or jsonb_typeof(ratings)<>'array' then raise exception 'invalid review' using errcode='22023'; end if;
  select count(*) into expected from rush.rubric_criteria where rubric_id=v_rubric_id;
  if (select count(*) from jsonb_array_elements(ratings))<>expected or (select count(distinct x->>'criterionId') from jsonb_array_elements(ratings)x)<>expected
    or exists(select 1 from jsonb_array_elements(ratings)x where (x->>'score')!~'^[1-5]$' or not exists(select 1 from rush.rubric_criteria c where c.id=x->>'criterionId' and c.rubric_id=v_rubric_id))
  then raise exception 'every criterion needs one score' using errcode='22023'; end if;
  select 100*sum(c.weight*(((x->>'score')::numeric-1)/4))/sum(c.weight) into weighted from jsonb_array_elements(ratings)x join rush.rubric_criteria c on c.id=x->>'criterionId';
  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, version, ratings,
    recommendation, evidence, score, submitted_at
  )
  select 'screening_review', gen_random_uuid()::text, target_assignment_id, actor, 1,
    jsonb_agg(jsonb_build_object(
      'criterionId', item->>'criterionId', 'score', (item->>'score')::integer,
      'note', left(nullif(trim(item->>'note'), ''), 2000)
    ) order by item->>'criterionId'),
    review_recommendation, trim(review_evidence), weighted, now()
  from jsonb_array_elements(ratings) item
  returning source_id into v_review_id;
  update rush.screening_assignments set status='SUBMITTED',updated_at=now() where id=target_assignment_id;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(actor,target_cycle,'SCREENING_REVIEW_SUBMITTED','ScreeningReview',v_review_id);
  return weighted;
end $_$;

drop table rush.screening_ratings_before_cutover, rush.screening_reviews_before_cutover;

commit;
