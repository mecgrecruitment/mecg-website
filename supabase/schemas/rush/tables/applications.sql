CREATE TABLE "rush"."applications" (
  "id"                          text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "pnm_id"                      text                     NOT NULL,
  "cycle_id"                    text                     NOT NULL,
  "submitted_at"                timestamp with time zone,
  "created_at"                  timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"                  timestamp with time zone NOT NULL DEFAULT now(),
  "resume_storage_path"         text,
  "draft_payload"               jsonb,
  "offer_response"              text,
  "offer_responded_at"          timestamp with time zone,
  "process_survey_submitted_at" timestamp with time zone,
  "offer_expires_at"            timestamp with time zone,
  "headshot_storage_path"       text,
  "draft_revision"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "draft_mutation_id"           uuid,
  "draft_mutation_expected"     uuid,
  "draft_mutation_payload"      jsonb,
  CONSTRAINT "applications_headshot_storage_path_check"
    CHECK (((headshot_storage_path IS NULL) OR (headshot_storage_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]+/[0-9a-f-]{36}\.(webp|jpg)$'::text))),
  CONSTRAINT "applications_offer_response_check" CHECK (((offer_response IS NULL) OR (offer_response = ANY (ARRAY['ACCEPTED'::text, 'DECLINED'::text])))),
  CONSTRAINT "applications_pkey" PRIMARY KEY (id),
  CONSTRAINT "applications_pnm_id_cycle_id_key" UNIQUE (pnm_id, cycle_id),
  CONSTRAINT "applications_resume_storage_path_check"
    CHECK (((resume_storage_path IS NULL) OR (resume_storage_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]+/(resume|[0-9a-f-]{36})\.pdf$'::text))),
  CONSTRAINT "applications_pnm_id_fkey" FOREIGN KEY (pnm_id) REFERENCES rush.pnms(id)
);

ALTER TABLE "rush"."applications"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."applications"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."applications"
  ADD COLUMN "status" rush.application_status NOT NULL DEFAULT 'SUBMITTED'::rush.application_status;

CREATE INDEX applications_cycle_status_idx ON rush.applications USING btree (cycle_id, status);

CREATE TRIGGER application_draft_revision
  BEFORE UPDATE ON rush.applications
  FOR EACH ROW
  EXECUTE FUNCTION rush.bump_application_draft_revision();

CREATE TRIGGER applications_portal_guard
  BEFORE INSERT OR UPDATE ON rush.applications
  FOR EACH ROW
  EXECUTE FUNCTION rush.enforce_application_portal();

CREATE TRIGGER applications_require_ready_resume
  BEFORE INSERT OR UPDATE OF resume_storage_path ON rush.applications
  FOR EACH ROW
  EXECUTE FUNCTION rush.require_ready_resume();

CREATE TRIGGER applications_set_updated_at
  BEFORE UPDATE ON rush.applications
  FOR EACH ROW
  EXECUTE FUNCTION rush.set_updated_at();

CREATE TRIGGER schedule_reminder_on_draft_change
  AFTER UPDATE OF status, pnm_id, cycle_id ON rush.applications
  FOR EACH ROW
  WHEN ((new.status = 'DRAFT'::rush.application_status))
  EXECUTE FUNCTION rush.schedule_reminder_change();

CREATE TRIGGER schedule_reminder_on_draft_insert
  AFTER INSERT ON rush.applications
  FOR EACH ROW
  WHEN ((new.status = 'DRAFT'::rush.application_status))
  EXECUTE FUNCTION rush.schedule_reminder_change();

CREATE TRIGGER sync_headshot_document
  AFTER INSERT OR UPDATE OF headshot_storage_path ON rush.applications
  FOR EACH ROW
  EXECUTE FUNCTION rush.sync_headshot_document();

CREATE POLICY "applications_read_internal" ON "rush"."applications"
  FOR SELECT
  TO "authenticated"
  USING
    (((NOT COALESCE((id IN ( SELECT rush.actor_conflicted_application_ids() AS actor_conflicted_application_ids)), false)) AND ((cycle_id IN ( SELECT
    rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)) OR
    (status <> 'DRAFT'::rush.application_status AND cycle_id IN (SELECT rush.actor_cycles_with_role(ARRAY['PANEL'::rush.member_role]))) OR
    ((cycle_id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) AND (NOT COALESCE((cycle_id IN ( SELECT
    rush.actor_active_screening_reviewer_cycles() AS actor_active_screening_reviewer_cycles)),
    false))) OR
    ((id IN ( SELECT rush.actor_assigned_application_ids() AS actor_assigned_application_ids)) AND (NOT COALESCE((cycle_id IN ( SELECT rush.actor_active_screening_reviewer_cycles()
    AS actor_active_screening_reviewer_cycles)), false))))));

CREATE POLICY "applications_read_self" ON "rush"."applications"
  FOR SELECT
  TO "authenticated"
  USING ((id IN ( SELECT rush.actor_owned_application_ids() AS actor_owned_application_ids)));

GRANT SELECT ON TABLE "rush"."applications" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."applications" TO "postgres", "service_role";
