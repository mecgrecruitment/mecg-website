CREATE TABLE "rush"."decisions" (
  "id"                    text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"              text                     NOT NULL,
  "application_id"        text                     NOT NULL,
  "reason"                text                     NOT NULL,
  "created_by_id"         uuid                     NOT NULL,
  "supersedes_id"         text,
  "created_at"            timestamp with time zone NOT NULL DEFAULT now(),
  "locked_at"             timestamp with time zone,
  "released_at"           timestamp with time zone,
  "communication_preview" text,
  "hash_derived"          boolean                  NOT NULL DEFAULT false,
  CONSTRAINT "decisions_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id),
  CONSTRAINT "decisions_check" CHECK (((supersedes_id IS NULL) OR (supersedes_id <> id))),
  CONSTRAINT "decisions_communication_preview_check"
    CHECK (((communication_preview IS NULL) OR ((char_length(TRIM(BOTH FROM communication_preview)) >= 1) AND (char_length(TRIM(BOTH FROM communication_preview)) <= 4000)))),
  CONSTRAINT "decisions_pkey" PRIMARY KEY (id),
  CONSTRAINT "decisions_reason_check" CHECK (((char_length(TRIM(BOTH FROM reason)) >= 1) AND (char_length(TRIM(BOTH FROM reason)) <= 4000))),
  CONSTRAINT "decisions_supersedes_id_fkey" FOREIGN KEY (supersedes_id) REFERENCES rush.decisions(id),
  CONSTRAINT "decisions_created_by_id_fkey" FOREIGN KEY (created_by_id) REFERENCES rush.profiles(id),
  CONSTRAINT "decisions_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id)
);

ALTER TABLE "rush"."decisions"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."decisions"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."decisions"
  ADD COLUMN "outcome" rush.decision_outcome NOT NULL;

ALTER TABLE "rush"."decisions"
  ADD COLUMN "status" rush.decision_status NOT NULL DEFAULT 'PENDING'::rush.decision_status;

CREATE INDEX decisions_cycle_status_idx ON rush.decisions USING btree (cycle_id, status);

CREATE UNIQUE INDEX decisions_one_active_per_application_idx ON rush.decisions USING btree (application_id)
  WHERE (status = ANY (ARRAY['PENDING'::rush.decision_status, 'APPROVED'::rush.decision_status, 'LOCKED'::rush.decision_status, 'RELEASED'::rush.decision_status]));

CREATE POLICY "decisions_read_owner_or_panel" ON "rush"."decisions"
  FOR SELECT
  TO "authenticated"
  USING
    ((((status = 'RELEASED'::rush.decision_status) AND (application_id IN ( SELECT rush.actor_owned_application_ids() AS actor_owned_application_ids))) OR ((cycle_id IN ( SELECT
    rush.actor_cycles_with_role(ARRAY['PANEL'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)) AND
    (NOT COALESCE((application_id IN ( SELECT rush.actor_conflicted_application_ids() AS actor_conflicted_application_ids)), false)))));

GRANT SELECT ON TABLE "rush"."decisions" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."decisions" TO "postgres", "service_role";
