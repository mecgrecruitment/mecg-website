CREATE TABLE "rush"."job_drain_run" (
  "id"          bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "started_at"  timestamp with time zone NOT NULL,
  "finished_at" timestamp with time zone NOT NULL DEFAULT now(),
  "claimed"     integer                  NOT NULL DEFAULT 0,
  "done"        integer                  NOT NULL DEFAULT 0,
  "retried"     integer                  NOT NULL DEFAULT 0,
  "dead"        integer                  NOT NULL DEFAULT 0,
  "lost"        integer                  NOT NULL DEFAULT 0,
  "error"       text,
  CONSTRAINT "job_drain_run_error_check" CHECK (((error IS NULL) OR (char_length(error) <= 300))),
  CONSTRAINT "job_drain_run_pkey" PRIMARY KEY (id)
);

ALTER TABLE "rush"."job_drain_run"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."job_drain_run"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX job_drain_run_finished_idx ON rush.job_drain_run USING btree (finished_at DESC);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."job_drain_run" TO "postgres";

REVOKE ALL ON TABLE rush.job_drain_run FROM authenticated;

REVOKE ALL ON TABLE rush.job_drain_run FROM service_role;
