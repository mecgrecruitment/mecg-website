CREATE TABLE "rush"."screening_packets" (
  "id"               text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "batch_id"         text                     NOT NULL,
  "application_id"   text                     NOT NULL,
  "candidate_code"   text                     NOT NULL,
  "content"          jsonb                    NOT NULL,
  "content_hash"     text                     NOT NULL,
  "redaction_status" text                     NOT NULL DEFAULT 'PENDING'::text,
  "approved_by"      uuid,
  "approved_at"      timestamp with time zone,
  "created_at"       timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "screening_packets_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "screening_packets_approved_by_fkey" FOREIGN KEY (approved_by) REFERENCES rush.profiles(id),
  CONSTRAINT "screening_packets_batch_id_application_id_key" UNIQUE (batch_id, application_id),
  CONSTRAINT "screening_packets_batch_id_candidate_code_key" UNIQUE (batch_id, candidate_code),
  CONSTRAINT "screening_packets_batch_id_fkey" FOREIGN KEY (batch_id) REFERENCES rush.screening_batches(id) ON DELETE CASCADE,
  CONSTRAINT "screening_packets_pkey" PRIMARY KEY (id),
  CONSTRAINT "screening_packets_redaction_status_check" CHECK ((redaction_status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text])))
);

ALTER TABLE "rush"."screening_packets"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."screening_packets"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX screening_packets_batch_status_idx ON rush.screening_packets USING btree (batch_id, redaction_status);

GRANT SELECT ON TABLE "rush"."screening_packets" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."screening_packets" TO "postgres", "service_role";
