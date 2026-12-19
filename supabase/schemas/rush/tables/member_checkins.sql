CREATE TABLE "rush"."member_checkins" (
  "id"            text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "member_id"     uuid                     NOT NULL,
  "event_id"      text                     NOT NULL,
  "checked_in_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "member_checkins_event_id_fkey" FOREIGN KEY (event_id) REFERENCES rush.events(id) ON DELETE CASCADE,
  CONSTRAINT "member_checkins_member_id_event_id_key" UNIQUE (member_id, event_id),
  CONSTRAINT "member_checkins_pkey" PRIMARY KEY (id),
  CONSTRAINT "member_checkins_member_id_fkey" FOREIGN KEY (member_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."member_checkins"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."member_checkins"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "member_checkins_read_own_or_staff" ON "rush"."member_checkins"
  FOR SELECT
  TO "authenticated"
  USING
    (((member_id = ( SELECT rush.actor_id() AS actor_id)) OR (rush.event_cycle_id(event_id) IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role,
    'PANEL'::rush.member_role, 'OWNER'::rush.member_role, 'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role))));

GRANT SELECT ON TABLE "rush"."member_checkins" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."member_checkins" TO "postgres", "service_role";
