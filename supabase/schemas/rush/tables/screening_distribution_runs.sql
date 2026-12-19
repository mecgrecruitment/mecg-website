CREATE TABLE "rush"."screening_distribution_runs" (
  "id"               text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "batch_id"         text                     NOT NULL,
  "seed_commitment"  text                     NOT NULL,
  "assignment_count" integer                  NOT NULL,
  "summary"          jsonb                    NOT NULL,
  "created_by"       uuid                     NOT NULL,
  "created_at"       timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "screening_distribution_runs_batch_id_fkey" FOREIGN KEY (batch_id) REFERENCES rush.screening_batches(id) ON DELETE CASCADE,
  CONSTRAINT "screening_distribution_runs_created_by_fkey" FOREIGN KEY (created_by) REFERENCES rush.profiles(id),
  CONSTRAINT "screening_distribution_runs_pkey" PRIMARY KEY (id)
);

ALTER TABLE "rush"."screening_distribution_runs"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."screening_distribution_runs"
  FORCE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE "rush"."screening_distribution_runs" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."screening_distribution_runs" TO "postgres", "service_role";
