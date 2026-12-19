CREATE TABLE "rush"."event_impressions" (
  "id"             text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "event_id"       text                     NOT NULL,
  "application_id" text                     NOT NULL,
  "member_id"      uuid                     NOT NULL,
  "score"          integer,
  "tags"           text[]                   NOT NULL DEFAULT '{}'::text[],
  "note"           text                     NOT NULL DEFAULT ''::text,
  "created_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "legacy_numeric" boolean                  NOT NULL DEFAULT false,
  "legacy_score"   integer,
  CONSTRAINT "event_impressions_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "event_impressions_event_id_application_id_member_id_key" UNIQUE (event_id, application_id, member_id),
  CONSTRAINT "event_impressions_legacy_score_check" CHECK (((legacy_score IS NULL) OR ((legacy_score >= 1) AND (legacy_score <= 5)))),
  CONSTRAINT "event_impressions_legacy_score_only_check"
    CHECK (((score IS NULL) AND ((legacy_numeric AND ((legacy_score >= 1) AND (legacy_score <= 5))) OR ((NOT legacy_numeric) AND (legacy_score IS NULL))))),
  CONSTRAINT "event_impressions_note_check" CHECK ((char_length(note) <= 1000)),
  CONSTRAINT "event_impressions_pkey" PRIMARY KEY (id),
  CONSTRAINT "event_impressions_score_check" CHECK (((score >= 1) AND (score <= 5))),
  CONSTRAINT "event_impressions_tags_check" CHECK (((array_length(tags, 1) IS NULL) OR (array_length(tags, 1) <= 6))),
  CONSTRAINT "event_impressions_event_id_fkey" FOREIGN KEY (event_id) REFERENCES rush.events(id) ON DELETE CASCADE,
  CONSTRAINT "event_impressions_member_id_fkey" FOREIGN KEY (member_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."event_impressions"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."event_impressions"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX event_impressions_event_application_idx ON rush.event_impressions USING btree (event_id, application_id);

CREATE POLICY "event_impressions_read_own_or_staff" ON "rush"."event_impressions"
  FOR SELECT
  TO "authenticated"
  USING
    (((member_id = ( SELECT rush.actor_id() AS actor_id)) OR (rush.event_cycle_id(event_id) IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role,
    'PANEL'::rush.member_role, 'OWNER'::rush.member_role, 'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role))));

GRANT SELECT ON TABLE "rush"."event_impressions" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."event_impressions" TO "postgres", "service_role";

COMMENT ON COLUMN "rush"."event_impressions"."legacy_numeric" IS 'True only for a numeric impression created before qualitative observations replaced event scoring.';

COMMENT ON COLUMN "rush"."event_impressions"."legacy_score" IS 'Historic numeric impression retained for audit only and never used as decision evidence.';

COMMENT ON COLUMN "rush"."event_impressions"."score" IS 'Retired numeric field, always null. Formal rubric evaluations are the only merit score.';
