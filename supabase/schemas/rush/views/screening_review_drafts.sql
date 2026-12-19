CREATE VIEW "rush"."screening_review_drafts" AS  SELECT assignment_id,
    reviewer_id,
    rubric_id,
    ratings,
    evidence,
    recommendation,
    created_at,
    updated_at,
    revision,
    mutation_id,
    mutation_payload,
    confirmed_result
   FROM rush.assessments
  WHERE (source = 'screening_draft'::text);

CREATE TRIGGER insert_draft
  INSTEAD OF INSERT ON rush.screening_review_drafts
  FOR EACH ROW
  EXECUTE FUNCTION rush.insert_compatible_assessment_draft('screening_draft');

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."screening_review_drafts" TO "postgres";

REVOKE ALL ON TABLE "rush"."screening_review_drafts" FROM "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "rush"."screening_review_drafts" TO "service_role";

REVOKE ALL ON TABLE rush.screening_review_drafts FROM authenticated;
