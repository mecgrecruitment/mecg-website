CREATE OR REPLACE FUNCTION rush.reassign_evaluator (
  target_assignment_id     text,
  replacement_evaluator_id uuid
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare assignment_row rush.evaluation_assignments%rowtype; target_cycle text;
begin
  select * into assignment_row from rush.evaluation_assignments where id = target_assignment_id for update;
  if assignment_row.id is null then raise exception 'assignment missing' using errcode = 'P0002'; end if;
  select cycle_id into target_cycle from rush.rounds where id = assignment_row.round_id;
  if not rush.has_cycle_capability(target_cycle, 'APPLICANT_OPERATIONS') then raise exception 'forbidden' using errcode = '42501'; end if;
  if assignment_row.evaluator_id = replacement_evaluator_id then return target_assignment_id; end if;
  if assignment_row.status <> 'ASSIGNED' or exists(select 1 from rush.evaluations where assignment_id = target_assignment_id)
  then raise exception 'assignment has evidence' using errcode = '55000'; end if;
  if not exists(select 1 from rush.memberships where cycle_id = target_cycle and user_id = replacement_evaluator_id and active)
    or exists(select 1 from rush.conflict_declarations where application_id = assignment_row.application_id and declarer_id = replacement_evaluator_id)
  then raise exception 'replacement evaluator ineligible' using errcode = '42501'; end if;
  if rush.is_enrolled_screening_reviewer(target_cycle, replacement_evaluator_id)
  then raise exception 'replacement evaluator ineligible' using errcode = '42501'; end if;
  update rush.evaluation_assignments set evaluator_id = replacement_evaluator_id, updated_at = now() where id = target_assignment_id;
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
  values(rush.actor_id(), target_cycle, 'EVALUATOR_REASSIGNED', 'EvaluationAssignment', target_assignment_id,
    jsonb_build_object('fromEvaluatorId', assignment_row.evaluator_id, 'toEvaluatorId', replacement_evaluator_id));
  return target_assignment_id;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."reassign_evaluator"(text, uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."reassign_evaluator"(text, uuid) FROM PUBLIC;
