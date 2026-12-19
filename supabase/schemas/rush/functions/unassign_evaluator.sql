CREATE OR REPLACE FUNCTION rush.unassign_evaluator (
  target_assignment_id text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare assignment_row rush.evaluation_assignments%rowtype; target_cycle text;
begin
  select * into assignment_row from rush.evaluation_assignments where id = target_assignment_id for update;
  if assignment_row.id is null then return false; end if;
  select cycle_id into target_cycle from rush.rounds where id = assignment_row.round_id;
  if not rush.has_cycle_capability(target_cycle, 'APPLICANT_OPERATIONS') then raise exception 'forbidden' using errcode = '42501'; end if;
  if assignment_row.status <> 'ASSIGNED' or exists(select 1 from rush.evaluations where assignment_id = target_assignment_id)
  then raise exception 'assignment has evidence' using errcode = '55000'; end if;
  delete from rush.evaluation_assignments where id = target_assignment_id;
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
  values(rush.actor_id(), target_cycle, 'EVALUATOR_UNASSIGNED', 'EvaluationAssignment', target_assignment_id,
    jsonb_build_object('evaluatorId', assignment_row.evaluator_id, 'applicationId', assignment_row.application_id, 'roundId', assignment_row.round_id));
  return true;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."unassign_evaluator"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."unassign_evaluator"(text) FROM PUBLIC;
