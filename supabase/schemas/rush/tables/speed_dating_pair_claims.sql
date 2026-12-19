CREATE TABLE "rush"."speed_dating_pair_claims" (
  "pair_id"      text                     NOT NULL,
  "evaluator_id" uuid                     NOT NULL,
  "claimed_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "submitted_at" timestamp with time zone,
  CONSTRAINT "speed_dating_pair_claims_evaluator_id_fkey" FOREIGN KEY (evaluator_id) REFERENCES rush.profiles(id) ON DELETE RESTRICT,
  CONSTRAINT "speed_dating_pair_claims_pkey" PRIMARY KEY (pair_id, evaluator_id),
  CONSTRAINT "speed_dating_pair_claims_pair_id_fkey" FOREIGN KEY (pair_id) REFERENCES rush.speed_dating_pairs(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."speed_dating_pair_claims"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."speed_dating_pair_claims"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX speed_dating_pair_claims_evaluator_idx ON rush.speed_dating_pair_claims USING btree (evaluator_id, claimed_at DESC);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."speed_dating_pair_claims" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.speed_dating_pair_claims FROM authenticated;
