CREATE OR REPLACE FUNCTION rush.require_round_calibration_before_evaluation()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."require_round_calibration_before_evaluation"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."require_round_calibration_before_evaluation"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.require_round_calibration_before_evaluation() FROM authenticated;
