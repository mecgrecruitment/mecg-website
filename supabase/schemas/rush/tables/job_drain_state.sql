CREATE TABLE "rush"."job_drain_state" (
  "singleton"       boolean                  NOT NULL DEFAULT true,
  "last_run_at"     timestamp with time zone,
  "last_success_at" timestamp with time zone,
  "last_error"      text,
  "last_pruned_at"  timestamp with time zone,
  CONSTRAINT "job_drain_state_pkey" PRIMARY KEY (singleton),
  CONSTRAINT "job_drain_state_singleton_check" CHECK (singleton)
);

ALTER TABLE "rush"."job_drain_state"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."job_drain_state"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."job_drain_state" TO "postgres";

REVOKE ALL ON TABLE rush.job_drain_state FROM authenticated;

REVOKE ALL ON TABLE rush.job_drain_state FROM service_role;
