CREATE OR REPLACE FUNCTION rush.insert_compatible_assessment_draft()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  draft jsonb := to_jsonb(new);
begin
  insert into rush.assessments (
    source, source_id, assignment_id, reviewer_id, rubric_id, status, ratings,
    evidence, recommendation, created_at, updated_at, revision, mutation_id, mutation_payload, confirmed_result
  ) values (
    tg_argv[0], new.assignment_id, new.assignment_id,
    coalesce(draft->>'evaluator_id', draft->>'reviewer_id')::uuid, new.rubric_id, 'DRAFT', new.ratings,
    new.evidence, draft->>'recommendation', new.created_at, new.updated_at, new.revision,
    new.mutation_id, new.mutation_payload, new.confirmed_result
  );
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."insert_compatible_assessment_draft"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."insert_compatible_assessment_draft"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.insert_compatible_assessment_draft() FROM authenticated;

REVOKE ALL ON FUNCTION rush.insert_compatible_assessment_draft() FROM service_role;
