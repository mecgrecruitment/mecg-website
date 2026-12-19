CREATE VIEW "rush"."criterion_ratings" WITH (security_barrier=true) AS  SELECT r.id,
    a.source_id AS evaluation_id,
    r."criterionId" AS criterion_id,
    r.score,
    r.note
   FROM (rush.assessments a
     CROSS JOIN LATERAL jsonb_to_recordset(a.ratings) r(id text, "criterionId" text, score integer, note text))
  WHERE ((a.source = 'evaluation'::text) AND rush.can_read_compatibility_interview_ratings(a.assignment_id, a.reviewer_id, a.status));

CREATE TRIGGER write_interview_rating
  INSTEAD OF INSERT OR DELETE OR UPDATE ON rush.criterion_ratings
  FOR EACH ROW
  EXECUTE FUNCTION rush.write_interview_rating_compatibility();

GRANT SELECT ON TABLE "rush"."criterion_ratings" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."criterion_ratings" TO "postgres";

REVOKE ALL ON TABLE "rush"."criterion_ratings" FROM "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "rush"."criterion_ratings" TO "service_role";
