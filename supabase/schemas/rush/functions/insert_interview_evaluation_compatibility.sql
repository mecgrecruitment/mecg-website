CREATE OR REPLACE FUNCTION rush.insert_interview_evaluation_compatibility()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."insert_interview_evaluation_compatibility"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."insert_interview_evaluation_compatibility"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.insert_interview_evaluation_compatibility() FROM authenticated;

REVOKE ALL ON FUNCTION rush.insert_interview_evaluation_compatibility() FROM service_role;
