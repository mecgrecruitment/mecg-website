CREATE VIEW "rush"."evaluations" WITH (security_barrier=true) AS  SELECT source_id AS id,
    assignment_id,
    reviewer_id AS evaluator_id,
    rubric_id,
    version,
    status,
    CASE WHEN pg_has_role(current_user, 'service_role', 'USAGE') OR reviewer_id = (SELECT rush.actor_id()) OR EXISTS (
      SELECT 1 FROM rush.evaluation_assignments assignment JOIN rush.rounds round ON round.id = assignment.round_id
      WHERE assignment.id = assessments.assignment_id AND rush.has_cycle_capability(round.cycle_id, 'CANDIDATE_ACCESS')
    ) THEN evidence END AS evidence,
    submitted_at,
    supersedes_id,
    voided_at,
    created_at,
    updated_at,
    session
   FROM rush.assessments
  WHERE ((source = 'evaluation'::text) AND rush.can_read_compatibility_evaluation(assignment_id, reviewer_id, status));

CREATE TRIGGER insert_interview_evaluation
  INSTEAD OF INSERT ON rush.evaluations
  FOR EACH ROW
  EXECUTE FUNCTION rush.insert_interview_evaluation_compatibility();

GRANT SELECT ON TABLE "rush"."evaluations" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."evaluations" TO "postgres";

REVOKE ALL ON TABLE "rush"."evaluations" FROM "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "rush"."evaluations" TO "service_role";
