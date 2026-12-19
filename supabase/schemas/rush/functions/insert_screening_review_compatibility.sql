CREATE OR REPLACE FUNCTION rush.insert_screening_review_compatibility()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."insert_screening_review_compatibility"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."insert_screening_review_compatibility"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.insert_screening_review_compatibility() FROM authenticated;

REVOKE ALL ON FUNCTION rush.insert_screening_review_compatibility() FROM service_role;
