CREATE OR REPLACE FUNCTION rush.assert_screening_draft_access (
  target_assignment_id text,
  lock_assignment      boolean
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid:=rush.actor_id(); a rush.screening_assignments%rowtype; context record;
begin
  if actor is null then raise exception 'unauthorized' using errcode='42501'; end if;
  if lock_assignment then
    select * into a from rush.screening_assignments where id=target_assignment_id for update;
  else
    select * into a from rush.screening_assignments where id=target_assignment_id;
  end if;
  if a.id is null or a.reviewer_id<>actor then raise exception 'assignment not found' using errcode='P0002'; end if;
  select b.cycle_id,p.application_id,p.batch_id into context
    from rush.screening_packets p join rush.screening_batches b on b.id=p.batch_id where p.id=a.packet_id;
  if not rush.is_eligible_screening_reviewer(context.cycle_id,actor)
    or not exists(select 1 from rush.screening_reviewers sr where sr.batch_id=context.batch_id and sr.reviewer_id=actor and sr.active)
    then raise exception 'reviewer access revoked' using errcode='42501'; end if;
  if exists(select 1 from rush.conflict_declarations c where c.application_id=context.application_id and c.declarer_id=actor)
    then raise exception 'conflict declared' using errcode='42501'; end if;
  if lock_assignment then
    perform 1 from rush.applications app where app.id=context.application_id and app.cycle_id=context.cycle_id and app.status not in ('DRAFT','WITHDRAWN') for share of app;
    if not found then raise exception 'applicant is not eligible for screening' using errcode='22023'; end if;
  elsif not exists(select 1 from rush.applications app where app.id=context.application_id and app.cycle_id=context.cycle_id and app.status not in ('DRAFT','WITHDRAWN')) then
    raise exception 'applicant is not eligible for screening' using errcode='22023';
  end if;
  if a.status='RECUSED' or (lock_assignment and (a.status<>'ASSIGNED' or exists(select 1 from rush.screening_reviews r where r.assignment_id=a.id)))
    then raise exception 'assignment closed' using errcode='55000'; end if;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."assert_screening_draft_access"(text, boolean) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."assert_screening_draft_access"(text, boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.assert_screening_draft_access(text, boolean) FROM authenticated;
