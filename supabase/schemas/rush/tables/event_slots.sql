CREATE TABLE "rush"."event_slots" (
  "id"        text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "event_id"  text                     NOT NULL,
  "starts_at" timestamp with time zone NOT NULL,
  "ends_at"   timestamp with time zone NOT NULL,
  "capacity"  integer                  NOT NULL DEFAULT 8,
  CONSTRAINT "event_slots_capacity_check" CHECK (((capacity >= 1) AND (capacity <= 80))),
  CONSTRAINT "event_slots_check" CHECK ((ends_at > starts_at)),
  CONSTRAINT "event_slots_pkey" PRIMARY KEY (id),
  CONSTRAINT "event_slots_event_id_fkey" FOREIGN KEY (event_id) REFERENCES rush.events(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."event_slots"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."event_slots"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX event_slots_event_id_idx ON rush.event_slots USING btree (event_id);

CREATE POLICY "slots_read" ON "rush"."event_slots"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM rush.events e
  WHERE
    ((e.id = event_slots.event_id) AND ((e.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['MEMBER'::rush.member_role, 'BOARD'::rush.member_role, 'PANEL'::rush.member_role,
    'OWNER'::rush.member_role]) AS actor_cycles_with_role)) OR (e.cycle_id IN ( SELECT rush.actor_application_cycle_ids() AS actor_application_cycle_ids)))))));

GRANT SELECT ON TABLE "rush"."event_slots" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."event_slots" TO "postgres", "service_role";
