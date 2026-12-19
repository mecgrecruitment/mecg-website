CREATE TABLE "rush"."buddy_bookings" (
  "id"             text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "slot_id"        text                     NOT NULL,
  "application_id" text                     NOT NULL,
  "created_at"     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "buddy_bookings_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "buddy_bookings_application_id_slot_id_key" UNIQUE (application_id, slot_id),
  CONSTRAINT "buddy_bookings_pkey" PRIMARY KEY (id),
  CONSTRAINT "buddy_bookings_slot_id_key" UNIQUE (slot_id),
  CONSTRAINT "buddy_bookings_slot_id_fkey" FOREIGN KEY (slot_id) REFERENCES rush.buddy_slots(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."buddy_bookings"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."buddy_bookings"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "buddy_bookings_read" ON "rush"."buddy_bookings"
  FOR SELECT
  TO "authenticated"
  USING (((application_id IN ( SELECT rush.actor_owned_application_ids() AS actor_owned_application_ids)) OR (EXISTS ( SELECT 1
   FROM rush.buddy_slots s
  WHERE
    ((s.id = buddy_bookings.slot_id) AND ((s.member_id = ( SELECT rush.actor_id() AS actor_id)) OR (s.cycle_id IN ( SELECT
    rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role))))))));

GRANT SELECT ON TABLE "rush"."buddy_bookings" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."buddy_bookings" TO "postgres", "service_role";
