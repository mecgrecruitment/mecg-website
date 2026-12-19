CREATE TABLE "rush"."screening_assignments" (
  "id"          text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "packet_id"   text                     NOT NULL,
  "reviewer_id" uuid                     NOT NULL,
  "status"      text                     NOT NULL DEFAULT 'ASSIGNED'::text,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "screening_assignments_packet_id_reviewer_id_key" UNIQUE (packet_id, reviewer_id),
  CONSTRAINT "screening_assignments_pkey" PRIMARY KEY (id),
  CONSTRAINT "screening_assignments_reviewer_id_fkey" FOREIGN KEY (reviewer_id) REFERENCES rush.profiles(id),
  CONSTRAINT "screening_assignments_status_check" CHECK ((status = ANY (ARRAY['ASSIGNED'::text, 'SUBMITTED'::text, 'RECUSED'::text, 'LOCKED'::text]))),
  CONSTRAINT "screening_assignments_packet_id_fkey" FOREIGN KEY (packet_id) REFERENCES rush.screening_packets(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."screening_assignments"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."screening_assignments"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX screening_assignments_reviewer_status_idx ON rush.screening_assignments USING btree (reviewer_id, status);

CREATE TRIGGER delete_assessment_draft
  AFTER DELETE ON rush.screening_assignments
  FOR EACH ROW
  EXECUTE FUNCTION rush.delete_assignment_assessments('screening_draft');

CREATE TRIGGER delete_screening_assessment
  AFTER DELETE ON rush.screening_assignments
  FOR EACH ROW
  EXECUTE FUNCTION rush.sync_screening_assessment_state();

CREATE TRIGGER screening_assignments_clear_inactive_draft
  AFTER UPDATE OF status ON rush.screening_assignments
  FOR EACH ROW
  EXECUTE FUNCTION rush.clear_inactive_screening_draft();

CREATE TRIGGER sync_screening_assessment_state
  AFTER UPDATE OF status, updated_at ON rush.screening_assignments
  FOR EACH ROW
  EXECUTE FUNCTION rush.sync_screening_assessment_state();

GRANT SELECT ON TABLE "rush"."screening_assignments" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."screening_assignments" TO "postgres", "service_role";
