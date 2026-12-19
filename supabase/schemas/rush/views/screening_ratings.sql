CREATE VIEW "rush"."screening_ratings" WITH (security_barrier=true) AS  SELECT a.source_id AS review_id,
    r."criterionId" AS criterion_id,
    r.score,
    r.note
   FROM (rush.assessments a
     CROSS JOIN LATERAL jsonb_to_recordset(a.ratings) r("criterionId" text, score integer, note text))
  WHERE ((a.source = 'screening_review'::text) AND pg_has_role(CURRENT_USER, 'service_role'::name, 'USAGE'::text));

CREATE TRIGGER write_rating
  INSTEAD OF INSERT OR DELETE OR UPDATE ON rush.screening_ratings
  FOR EACH ROW
  EXECUTE FUNCTION rush.write_screening_rating_compatibility();

GRANT SELECT ON TABLE "rush"."screening_ratings" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."screening_ratings" TO "postgres";

REVOKE ALL ON TABLE "rush"."screening_ratings" FROM "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "rush"."screening_ratings" TO "service_role";
