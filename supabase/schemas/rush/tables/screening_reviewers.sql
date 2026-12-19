CREATE TABLE "rush"."screening_reviewers" (
  "batch_id"    text    NOT NULL,
  "reviewer_id" uuid    NOT NULL,
  "capacity"    integer NOT NULL DEFAULT 100,
  "active"      boolean NOT NULL DEFAULT true,
  CONSTRAINT "screening_reviewers_batch_id_fkey" FOREIGN KEY (batch_id) REFERENCES rush.screening_batches(id) ON DELETE CASCADE,
  CONSTRAINT "screening_reviewers_capacity_check" CHECK (((capacity >= 1) AND (capacity <= 1000))),
  CONSTRAINT "screening_reviewers_pkey" PRIMARY KEY (batch_id, reviewer_id),
  CONSTRAINT "screening_reviewers_reviewer_id_fkey" FOREIGN KEY (reviewer_id) REFERENCES rush.profiles(id)
);

ALTER TABLE "rush"."screening_reviewers"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."screening_reviewers"
  FORCE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE "rush"."screening_reviewers" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."screening_reviewers" TO "postgres", "service_role";
