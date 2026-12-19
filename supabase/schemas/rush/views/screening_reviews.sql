CREATE VIEW "rush"."screening_reviews" WITH (security_barrier=true) AS  SELECT source_id AS id,
    assignment_id,
    reviewer_id,
    recommendation,
    evidence,
    score,
    submitted_at
   FROM rush.assessments
  WHERE ((source = 'screening_review'::text) AND pg_has_role(CURRENT_USER, 'service_role'::name, 'USAGE'::text));

CREATE TRIGGER insert_review
  INSTEAD OF INSERT ON rush.screening_reviews
  FOR EACH ROW
  EXECUTE FUNCTION rush.insert_screening_review_compatibility();

GRANT SELECT ON TABLE "rush"."screening_reviews" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."screening_reviews" TO "postgres";

REVOKE ALL ON TABLE "rush"."screening_reviews" FROM "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "rush"."screening_reviews" TO "service_role";
