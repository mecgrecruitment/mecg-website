CREATE TABLE "rush"."application_documents" (
  "id"                text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "application_id"    text,
  "owner_user_id"     uuid                     NOT NULL,
  "cycle_id"          text                     NOT NULL,
  "kind"              text                     NOT NULL DEFAULT 'RESUME'::text,
  "object_path"       text                     NOT NULL,
  "original_filename" text                     NOT NULL,
  "declared_size"     integer                  NOT NULL,
  "verified_size"     integer,
  "sha256"            text,
  "page_count"        integer,
  "status"            text                     NOT NULL DEFAULT 'PENDING'::text,
  "rejection_reason"  text,
  "created_at"        timestamp with time zone NOT NULL DEFAULT now(),
  "ready_at"          timestamp with time zone,
  "superseded_at"     timestamp with time zone,
  "deleted_at"        timestamp with time zone,
  CONSTRAINT "application_documents_declared_size_check" CHECK (((declared_size >= 1) AND (declared_size <= 10485760))),
  CONSTRAINT "application_documents_kind_check" CHECK ((kind = 'RESUME'::text)),
  CONSTRAINT "application_documents_object_path_check" CHECK ((object_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]+/([0-9a-f-]{36}|resume)\.pdf$'::text)),
  CONSTRAINT "application_documents_object_path_key" UNIQUE (object_path),
  CONSTRAINT "application_documents_original_filename_check" CHECK (((char_length(original_filename) >= 1) AND (char_length(original_filename) <= 255))),
  CONSTRAINT "application_documents_page_count_check" CHECK (((page_count IS NULL) OR ((page_count >= 1) AND (page_count <= 20)))),
  CONSTRAINT "application_documents_pkey" PRIMARY KEY (id),
  CONSTRAINT "application_documents_rejection_reason_check" CHECK (((rejection_reason IS NULL) OR (char_length(rejection_reason) <= 240))),
  CONSTRAINT "application_documents_sha256_check" CHECK (((sha256 IS NULL) OR (sha256 ~ '^[0-9a-f]{64}$'::text))),
  CONSTRAINT "application_documents_status_check"
    CHECK ((status = ANY (ARRAY['PENDING'::text, 'READY'::text, 'ATTACHED'::text, 'REJECTED'::text, 'SUPERSEDED'::text, 'DELETED'::text]))),
  CONSTRAINT "application_documents_verified_size_check" CHECK (((verified_size >= 1) AND (verified_size <= 10485760))),
  CONSTRAINT "application_documents_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "application_documents_owner_user_id_fkey" FOREIGN KEY (owner_user_id) REFERENCES rush.profiles(id) ON DELETE CASCADE,
  CONSTRAINT "application_documents_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."application_documents"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."application_documents"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX application_documents_application_id_idx ON rush.application_documents USING btree (application_id);

CREATE UNIQUE INDEX application_documents_one_attached_resume_idx ON rush.application_documents USING btree (owner_user_id, cycle_id, kind)
  WHERE (status = 'ATTACHED'::text);

CREATE UNIQUE INDEX application_documents_one_ready_resume_idx ON rush.application_documents USING btree (owner_user_id, cycle_id, kind)
  WHERE (status = 'READY'::text);

CREATE INDEX application_documents_owner_cycle_created_idx ON rush.application_documents USING btree (owner_user_id, cycle_id, created_at DESC);

CREATE TRIGGER application_resume_draft_revision
  AFTER INSERT OR UPDATE OF status ON rush.application_documents
  FOR EACH ROW
  EXECUTE FUNCTION rush.invalidate_draft_after_resume_ready();

CREATE TRIGGER prevent_retired_resume_reattach
  BEFORE UPDATE OF status ON rush.application_documents
  FOR EACH ROW
  WHEN
    (((old.status = ANY (ARRAY['REJECTED'::text, 'SUPERSEDED'::text, 'DELETED'::text])) AND (new.status = ANY (ARRAY['PENDING'::text, 'READY'::text, 'ATTACHED'::text])) AND
    (split_part(old.object_path, '/'::text, 3) = (old.id || '.pdf'::text))))
  EXECUTE FUNCTION rush.prevent_retired_resume_reattach();

CREATE TRIGGER queue_retired_resume_removal
  AFTER UPDATE OF status ON rush.application_documents
  FOR EACH ROW
  WHEN
    (((new.status = ANY (ARRAY['REJECTED'::text, 'SUPERSEDED'::text])) AND (old.status IS DISTINCT FROM new.status) AND (split_part(new.object_path, '/'::text, 3) = (new.id ||
    '.pdf'::text))))
  EXECUTE FUNCTION rush.queue_retired_resume_removal();

CREATE TRIGGER sync_resume_document
  AFTER INSERT OR DELETE OR UPDATE ON rush.application_documents
  FOR EACH ROW
  EXECUTE FUNCTION rush.sync_resume_document();

CREATE POLICY "application_documents_internal_read" ON "rush"."application_documents"
  FOR SELECT
  TO "authenticated"
  USING
    (((status = 'ATTACHED'::text) AND (cycle_id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) AND (NOT
    COALESCE((application_id IN ( SELECT rush.actor_conflicted_application_ids() AS actor_conflicted_application_ids)), false))));

CREATE POLICY "application_documents_owner_read" ON "rush"."application_documents"
  FOR SELECT
  TO "authenticated"
  USING ((owner_user_id = ( SELECT rush.actor_id() AS actor_id)));

GRANT SELECT ON TABLE "rush"."application_documents" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."application_documents" TO "postgres", "service_role";
