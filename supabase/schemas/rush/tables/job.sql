CREATE TABLE "rush"."job" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "kind"            text                     NOT NULL,
  "payload"         jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "run_at"          timestamp with time zone NOT NULL DEFAULT now(),
  "attempts"        integer                  NOT NULL DEFAULT 0,
  "max_attempts"    integer                  NOT NULL DEFAULT 5,
  "lease_until"     timestamp with time zone,
  "lease_token"     uuid,
  "last_error"      text,
  "idempotency_key" text,
  "source_event_id" bigint,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "finished_at"     timestamp with time zone,
  CONSTRAINT "job_attempts_check" CHECK ((attempts >= 0)),
  CONSTRAINT "job_idempotency_key_check" CHECK (((idempotency_key IS NULL) OR ((char_length(idempotency_key) >= 1) AND (char_length(idempotency_key) <= 200)))),
  CONSTRAINT "job_idempotency_key_key" UNIQUE (idempotency_key),
  CONSTRAINT "job_kind_check" CHECK (((char_length(kind) >= 1) AND (char_length(kind) <= 80))),
  CONSTRAINT "job_last_error_check" CHECK (((last_error IS NULL) OR (char_length(last_error) <= 2000))),
  CONSTRAINT "job_max_attempts_check" CHECK (((max_attempts >= 1) AND (max_attempts <= 25))),
  CONSTRAINT "job_payload_check" CHECK ((jsonb_typeof(payload) = 'object'::text)),
  CONSTRAINT "job_pkey" PRIMARY KEY (id),
  CONSTRAINT "job_source_event_id_fkey" FOREIGN KEY (source_event_id) REFERENCES rush.event_log(id)
);

ALTER TABLE "rush"."job"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."job"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."job"
  ADD COLUMN "status" rush.job_status NOT NULL DEFAULT 'QUEUED'::rush.job_status;

ALTER TABLE "rush"."job"
  ADD CONSTRAINT "job_check" CHECK (((status = 'RUNNING'::rush.job_status) = (lease_until IS NOT NULL)));

CREATE INDEX job_claimable_idx ON rush.job USING btree (run_at)
  WHERE (status = 'QUEUED'::rush.job_status);

CREATE INDEX job_dead_idx ON rush.job USING btree (updated_at DESC)
  WHERE (status = 'DEAD'::rush.job_status);

CREATE INDEX job_leased_idx ON rush.job USING btree (lease_until)
  WHERE (status = 'RUNNING'::rush.job_status);

CREATE TRIGGER job_mirror_notification_status
  AFTER UPDATE OF status ON rush.job
  FOR EACH ROW
  WHEN ((old.status IS DISTINCT FROM new.status))
  EXECUTE FUNCTION rush.job_mirror_notification();

CREATE TRIGGER job_set_updated_at
  BEFORE UPDATE ON rush.job
  FOR EACH ROW
  EXECUTE FUNCTION rush.set_updated_at();

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."job" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.job FROM authenticated;
