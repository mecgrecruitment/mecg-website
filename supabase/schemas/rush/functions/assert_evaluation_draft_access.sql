CREATE OR REPLACE FUNCTION rush.assert_evaluation_draft_access (
  target_assignment_id text,
  for_write            boolean
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid:=rush.actor_id(); assignment_row rush.evaluation_assignments%rowtype; round_row rush.rounds%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode='42501'; end if;
  if for_write then
    -- submit_evaluation holds this same row lock through its cleanup trigger.
    select * into assignment_row from rush.evaluation_assignments where id=target_assignment_id for update;
  else
    select * into assignment_row from rush.evaluation_assignments where id=target_assignment_id;
  end if;
  if assignment_row.id is null or assignment_row.evaluator_id<>actor then raise exception 'assignment not found' using errcode='P0002'; end if;
  if for_write then
    select * into round_row from rush.rounds where id=assignment_row.round_id for share;
  else
    select * into round_row from rush.rounds where id=assignment_row.round_id;
  end if;
  if not rush.has_cycle_role(round_row.cycle_id,array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[]) then raise exception 'role revoked' using errcode='42501'; end if;
  if exists(select 1 from rush.conflict_declarations where application_id=assignment_row.application_id and declarer_id=actor) then raise exception 'conflict declared' using errcode='42501'; end if;
  if for_write then
    perform 1 from rush.applications a where a.id=assignment_row.application_id and a.cycle_id=round_row.cycle_id and a.status not in ('DRAFT','WITHDRAWN') for share of a;
    if not found then raise exception 'applicant is not eligible for evaluation' using errcode='22023'; end if;
  elsif not exists(select 1 from rush.applications a where a.id=assignment_row.application_id and a.cycle_id=round_row.cycle_id and a.status not in ('DRAFT','WITHDRAWN')) then
    raise exception 'applicant is not eligible for evaluation' using errcode='22023';
  end if;
  if for_write and (assignment_row.status not in ('ASSIGNED','IN_PROGRESS') or round_row.status<>'ACTIVE'
    or (round_row.closes_at is not null and round_row.closes_at<clock_timestamp())
    or exists(select 1 from rush.evaluations e where e.assignment_id=target_assignment_id and e.status in ('SUBMITTED','LOCKED')))
    then raise exception 'assignment closed' using errcode='55000'; end if;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."assert_evaluation_draft_access"(text, boolean) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."assert_evaluation_draft_access"(text, boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.assert_evaluation_draft_access(text, boolean) FROM authenticated;
