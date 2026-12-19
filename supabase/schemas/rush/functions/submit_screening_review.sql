CREATE OR REPLACE FUNCTION rush.submit_screening_review (
  target_assignment_id  text,
  ratings               jsonb,
  review_evidence       text,
  review_recommendation text
)
  RETURNS numeric
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_screening_review"(text, jsonb, text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_screening_review"(text, jsonb, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.submit_screening_review(text, jsonb, text, text) FROM authenticated;
