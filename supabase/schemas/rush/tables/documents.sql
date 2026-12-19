CREATE TABLE "rush"."documents" (
  "id"                  text                     NOT NULL,
  "kind"                text                     NOT NULL,
  "object_path"         text                     NOT NULL,
  "cycle_id"            text                     NOT NULL,
  "application_id"      text,
  "uploader_id"         uuid,
  "state"               text                     NOT NULL,
  "stage_enrollment_id" text,
  "file_name"           text,
  "upload_started_at"   timestamp with time zone,
  CONSTRAINT "document_attached_requires_application" CHECK (((state <> 'ATTACHED'::text) OR (application_id IS NOT NULL))),
  CONSTRAINT "documents_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "documents_kind_check" CHECK ((kind = ANY (ARRAY['RESUME'::text, 'HEADSHOT'::text, 'TAKE_HOME'::text]))),
  CONSTRAINT "documents_pkey" PRIMARY KEY (id),
  CONSTRAINT "documents_state_check" CHECK ((state = ANY (ARRAY['UPLOADING'::text, 'VALIDATED'::text, 'ATTACHED'::text, 'SUPERSEDED'::text, 'REJECTED'::text, 'PURGED'::text]))),
  CONSTRAINT "take_home_document_enrollment_kind" CHECK (((stage_enrollment_id IS NULL) OR (kind = 'TAKE_HOME'::text))),
  CONSTRAINT "take_home_document_scope" CHECK (((kind <> 'TAKE_HOME'::text) OR ((stage_enrollment_id IS NOT NULL) AND (application_id IS NOT NULL) AND (file_name IS
    NOT NULL) AND ((char_length(btrim(file_name)) >= 1) AND (char_length(btrim(file_name)) <= 255))))),
  CONSTRAINT "documents_uploader_id_fkey" FOREIGN KEY (uploader_id) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "documents_stage_enrollment_id_fkey" FOREIGN KEY (stage_enrollment_id) REFERENCES rush.round_participations(id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT "documents_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."documents"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."documents"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."documents"
  ADD COLUMN "bucket" text GENERATED ALWAYS AS (
CASE kind
    WHEN 'RESUME'::text THEN 'resumes'::text
    WHEN 'HEADSHOT'::text THEN 'candidate-photos'::text
    ELSE 'take-home'::text
END) STORED;

CREATE INDEX documents_application_file ON rush.documents USING btree (application_id, kind, object_path)
  WHERE (state = 'ATTACHED'::text);

CREATE INDEX documents_headshot_uploads_by_application ON rush.documents USING btree (application_id, upload_started_at)
  WHERE (kind = 'HEADSHOT'::text);

CREATE INDEX documents_kind_object_path ON rush.documents USING btree (kind, object_path);

CREATE INDEX take_home_documents_by_enrollment ON rush.documents USING btree (stage_enrollment_id, id)
  WHERE ((kind = 'TAKE_HOME'::text) AND (state = 'ATTACHED'::text));

CREATE TRIGGER check_take_home_document_scope
  BEFORE INSERT OR UPDATE OF kind, stage_enrollment_id, application_id, cycle_id ON rush.documents
  FOR EACH ROW
  WHEN ((new.kind = 'TAKE_HOME'::text))
  EXECUTE FUNCTION rush.assert_take_home_document_scope();

CREATE TRIGGER prevent_retired_headshot_reattach
  BEFORE UPDATE OF state ON rush.documents
  FOR EACH ROW
  WHEN
    (((old.kind = 'HEADSHOT'::text) AND (old.state = ANY (ARRAY['REJECTED'::text, 'SUPERSEDED'::text, 'PURGED'::text])) AND (new.state = ANY (ARRAY['UPLOADING'::text,
    'VALIDATED'::text, 'ATTACHED'::text]))))
  EXECUTE FUNCTION rush.prevent_retired_headshot_reattach();

CREATE TRIGGER queue_retired_headshot_removal
  AFTER UPDATE OF state ON rush.documents
  FOR EACH ROW
  WHEN (((new.kind = 'HEADSHOT'::text) AND (new.state = ANY (ARRAY['REJECTED'::text, 'SUPERSEDED'::text])) AND (old.state IS DISTINCT FROM new.state)))
  EXECUTE FUNCTION rush.queue_retired_headshot_removal();

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."documents" TO "postgres";

REVOKE ALL ON TABLE "rush"."documents" FROM "service_role";

GRANT SELECT ON TABLE "rush"."documents" TO "service_role";

REVOKE ALL ON TABLE rush.documents FROM authenticated;
