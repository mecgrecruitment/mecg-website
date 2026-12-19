CREATE TABLE "rush"."events" (
  "id"                   text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"             text,
  "name"                 text                     NOT NULL,
  "kind"                 text                     NOT NULL DEFAULT 'GENERAL'::text,
  "starts_at"            timestamp with time zone NOT NULL,
  "checkin_opens_at"     timestamp with time zone NOT NULL,
  "checkin_closes_at"    timestamp with time zone NOT NULL,
  "checkin_token_digest" text                     NOT NULL,
  "created_at"           timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"           timestamp with time zone NOT NULL DEFAULT now(),
  "location"             text,
  "visibility"           text                     NOT NULL DEFAULT 'INTERNAL'::text,
  "ends_at"              timestamp with time zone,
  "member_grading"       boolean                  NOT NULL DEFAULT false,
  CONSTRAINT "events_checkin_token_digest_key" UNIQUE (checkin_token_digest),
  CONSTRAINT "events_check" CHECK ((checkin_closes_at > checkin_opens_at)),
  CONSTRAINT "events_kind_check" CHECK (((char_length(TRIM(BOTH FROM kind)) >= 1) AND (char_length(TRIM(BOTH FROM kind)) <= 80))),
  CONSTRAINT "events_location_check" CHECK (((location IS NULL) OR ((char_length(TRIM(BOTH FROM location)) >= 1) AND (char_length(TRIM(BOTH FROM location)) <= 200)))),
  CONSTRAINT "events_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 160))),
  CONSTRAINT "events_pkey" PRIMARY KEY (id),
  CONSTRAINT "events_visibility_check" CHECK ((visibility = ANY (ARRAY['PUBLIC'::text, 'INVITE'::text, 'INTERNAL'::text]))),
  CONSTRAINT "events_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."events"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."events"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."events"
  ADD COLUMN "status" rush.event_status NOT NULL DEFAULT 'DRAFT'::rush.event_status;

CREATE INDEX events_cycle_id_idx ON rush.events USING btree (cycle_id);

CREATE TRIGGER events_set_updated_at
  BEFORE UPDATE ON rush.events
  FOR EACH ROW
  EXECUTE FUNCTION rush.set_updated_at();

CREATE POLICY "events_read_cycle_staff" ON "rush"."events"
  FOR SELECT
  TO "authenticated"
  USING
    ((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'PANEL'::rush.member_role, 'OWNER'::rush.member_role,
    'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role)));

CREATE POLICY "events_read_participant" ON "rush"."events"
  FOR SELECT
  TO "authenticated"
  USING
    (((cycle_id IN ( SELECT rush.actor_cycles_with_capability('EVENTS'::text) AS actor_cycles_with_capability)) OR (cycle_id IN ( SELECT rush.actor_application_cycle_ids() AS
    actor_application_cycle_ids))));

GRANT SELECT ON TABLE "rush"."events" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."events" TO "postgres", "service_role";
