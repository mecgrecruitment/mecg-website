CREATE TABLE "rush"."slot_rsvps" (
  "id"             text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "slot_id"        text                     NOT NULL,
  "application_id" text                     NOT NULL,
  "created_at"     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "slot_rsvps_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "slot_rsvps_pkey" PRIMARY KEY (id),
  CONSTRAINT "slot_rsvps_slot_id_application_id_key" UNIQUE (slot_id, application_id),
  CONSTRAINT "slot_rsvps_slot_id_fkey" FOREIGN KEY (slot_id) REFERENCES rush.event_slots(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."slot_rsvps"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."slot_rsvps"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "rsvps_read" ON "rush"."slot_rsvps"
  FOR SELECT
  TO "authenticated"
  USING (((application_id IN ( SELECT rush.actor_owned_application_ids() AS actor_owned_application_ids)) OR (EXISTS ( SELECT 1
   FROM (rush.event_slots s
     JOIN rush.events e ON ((e.id = s.event_id)))
  WHERE
    ((s.id = slot_rsvps.slot_id) AND (e.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS
    actor_cycles_with_role)))))));

GRANT SELECT ON TABLE "rush"."slot_rsvps" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."slot_rsvps" TO "postgres", "service_role";
