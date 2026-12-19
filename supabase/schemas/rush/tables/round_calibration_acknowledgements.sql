CREATE TABLE "rush"."round_calibration_acknowledgements" (
  "round_id"        text                     NOT NULL,
  "rubric_id"       text                     NOT NULL,
  "evaluator_id"    uuid                     NOT NULL,
  "acknowledged_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "round_calibration_acknowledgements_evaluator_id_fkey" FOREIGN KEY (evaluator_id) REFERENCES rush.profiles(id) ON DELETE CASCADE,
  CONSTRAINT "round_calibration_acknowledgements_pkey" PRIMARY KEY (round_id, rubric_id, evaluator_id),
  CONSTRAINT "round_calibration_acknowledgements_round_id_fkey" FOREIGN KEY (round_id) REFERENCES rush.rounds(id) ON DELETE CASCADE,
  CONSTRAINT "round_calibration_acknowledgements_rubric_id_fkey" FOREIGN KEY (rubric_id) REFERENCES rush.rubrics(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."round_calibration_acknowledgements"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."round_calibration_acknowledgements"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX round_calibration_acknowledgements_evaluator_idx ON rush.round_calibration_acknowledgements USING btree (evaluator_id, acknowledged_at DESC);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."round_calibration_acknowledgements" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.round_calibration_acknowledgements FROM authenticated;
