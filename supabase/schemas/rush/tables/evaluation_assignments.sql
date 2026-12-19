CREATE TABLE "rush"."evaluation_assignments" (
  "id"             text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "round_id"       text                     NOT NULL,
  "application_id" text                     NOT NULL,
  "evaluator_id"   uuid                     NOT NULL,
  "created_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "evaluation_assignments_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "evaluation_assignments_pkey" PRIMARY KEY (id),
  CONSTRAINT "evaluation_assignments_round_id_application_id_evaluator_id_key" UNIQUE (round_id, application_id, evaluator_id),
  CONSTRAINT "evaluation_assignments_evaluator_id_fkey" FOREIGN KEY (evaluator_id) REFERENCES rush.profiles(id),
  CONSTRAINT "evaluation_assignments_round_id_fkey" FOREIGN KEY (round_id) REFERENCES rush.rounds(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."evaluation_assignments"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."evaluation_assignments"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."evaluation_assignments"
  ADD COLUMN "status" rush.assignment_status NOT NULL DEFAULT 'ASSIGNED'::rush.assignment_status;

CREATE INDEX evaluation_assignments_evaluator_status_idx ON rush.evaluation_assignments USING btree (evaluator_id, status);

CREATE TRIGGER assignments_set_updated_at
  BEFORE UPDATE ON rush.evaluation_assignments
  FOR EACH ROW
  EXECUTE FUNCTION rush.set_updated_at();

CREATE TRIGGER delete_interview_assessments
  AFTER DELETE ON rush.evaluation_assignments
  FOR EACH ROW
  EXECUTE FUNCTION rush.delete_assignment_assessments('evaluation_draft', 'evaluation');

CREATE TRIGGER schedule_reminder_on_assignment_change
  AFTER UPDATE OF status, evaluator_id, round_id ON rush.evaluation_assignments
  FOR EACH ROW
  WHEN ((new.status = ANY (ARRAY['ASSIGNED'::rush.assignment_status, 'IN_PROGRESS'::rush.assignment_status])))
  EXECUTE FUNCTION rush.schedule_reminder_change();

CREATE TRIGGER schedule_reminder_on_assignment_insert
  AFTER INSERT ON rush.evaluation_assignments
  FOR EACH ROW
  WHEN ((new.status = ANY (ARRAY['ASSIGNED'::rush.assignment_status, 'IN_PROGRESS'::rush.assignment_status])))
  EXECUTE FUNCTION rush.schedule_reminder_change();

CREATE POLICY "assignments_read_evaluator_or_manager" ON "rush"."evaluation_assignments"
  FOR SELECT
  TO "authenticated"
  USING (((evaluator_id = ( SELECT rush.actor_id() AS actor_id)) OR (EXISTS ( SELECT 1
   FROM rush.rounds r
  WHERE
    ((r.id = evaluation_assignments.round_id) AND ((r.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'PANEL'::rush.member_role,
    'OWNER'::rush.member_role]) AS actor_cycles_with_role)) OR
    (r.cycle_id IN ( SELECT rush.actor_cycles_with_capability('APPLICANT_OPERATIONS'::text) AS actor_cycles_with_capability))))))));

GRANT SELECT ON TABLE "rush"."evaluation_assignments" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."evaluation_assignments" TO "postgres", "service_role";
