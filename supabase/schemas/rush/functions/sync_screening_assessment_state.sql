CREATE OR REPLACE FUNCTION rush.sync_screening_assessment_state()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."sync_screening_assessment_state"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."sync_screening_assessment_state"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.sync_screening_assessment_state() FROM authenticated;

REVOKE ALL ON FUNCTION rush.sync_screening_assessment_state() FROM service_role;
