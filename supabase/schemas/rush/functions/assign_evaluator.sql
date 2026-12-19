CREATE OR REPLACE FUNCTION rush.assign_evaluator (
  target_cycle_id       text,
  target_round_id       text,
  target_application_id text,
  target_evaluator_id   uuid
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$ declare result_id text; existing_status rush.assignment_status; begin if not rush.has_cycle_capability(target_cycle_id,'APPLICANT_OPERATIONS') then raise exception 'forbidden' using errcode='42501'; end if; if not exists(select 1 from rush.rush_cycles where id=target_cycle_id and status='IN_PROCESS') then raise exception 'cycle not in process' using errcode='55000'; end if; if not exists(select 1 from rush.rounds where id=target_round_id and cycle_id=target_cycle_id and status in ('DRAFT','PUBLISHED')) then raise exception 'round unavailable' using errcode='55000'; end if; if not exists(select 1 from rush.applications where id=target_application_id and cycle_id=target_cycle_id) then raise exception 'application missing' using errcode='P0002'; end if; if not exists(select 1 from rush.memberships where user_id=target_evaluator_id and cycle_id=target_cycle_id and active) then raise exception 'evaluator inactive' using errcode='42501'; end if; if exists(select 1 from rush.conflict_declarations where application_id=target_application_id and declarer_id=target_evaluator_id) then raise exception 'evaluator conflict' using errcode='42501'; end if; if rush.is_enrolled_screening_reviewer(target_cycle_id,target_evaluator_id) then raise exception 'screening reviewer cannot be assigned as an evaluator in the same cycle' using errcode='42501'; end if; select status into existing_status from rush.evaluation_assignments where round_id=target_round_id and application_id=target_application_id and evaluator_id=target_evaluator_id for update; if existing_status is not null and existing_status<>'ASSIGNED' then raise exception 'assignment locked' using errcode='55000'; end if; insert into rush.evaluation_assignments(round_id,application_id,evaluator_id) values(target_round_id,target_application_id,target_evaluator_id) on conflict(round_id,application_id,evaluator_id) do update set updated_at=now() returning id into result_id; insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(rush.actor_id(),target_cycle_id,'EVALUATOR_ASSIGNED','EvaluationAssignment',result_id); return result_id; end $function$;

GRANT EXECUTE ON FUNCTION "rush"."assign_evaluator"(text, text, text, uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."assign_evaluator"(text, text, text, uuid) FROM PUBLIC;
