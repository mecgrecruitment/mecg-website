CREATE VIEW "rush"."evaluation_drafts" AS  SELECT assignment_id,
    reviewer_id AS evaluator_id,
    rubric_id,
    ratings,
    evidence,
    created_at,
    updated_at,
    revision,
    mutation_id,
    mutation_payload,
    confirmed_result
   FROM rush.assessments
  WHERE (source = 'evaluation_draft'::text);

CREATE TRIGGER insert_draft
  INSTEAD OF INSERT ON rush.evaluation_drafts
  FOR EACH ROW
  EXECUTE FUNCTION rush.insert_compatible_assessment_draft('evaluation_draft');

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."evaluation_drafts" TO "postgres";

REVOKE ALL ON TABLE "rush"."evaluation_drafts" FROM "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "rush"."evaluation_drafts" TO "service_role";

REVOKE ALL ON TABLE rush.evaluation_drafts FROM authenticated;
