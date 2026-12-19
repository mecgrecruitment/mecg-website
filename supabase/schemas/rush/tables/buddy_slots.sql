CREATE TABLE "rush"."buddy_slots" (
  "id"         text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"   text                     NOT NULL,
  "member_id"  uuid                     NOT NULL,
  "starts_at"  timestamp with time zone NOT NULL,
  "ends_at"    timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "buddy_slots_check" CHECK ((ends_at > starts_at)),
  CONSTRAINT "buddy_slots_pkey" PRIMARY KEY (id),
  CONSTRAINT "buddy_slots_member_id_fkey" FOREIGN KEY (member_id) REFERENCES rush.profiles(id),
  CONSTRAINT "buddy_slots_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."buddy_slots"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."buddy_slots"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "buddy_slots_read" ON "rush"."buddy_slots"
  FOR SELECT
  TO "authenticated"
  USING
    (((member_id = ( SELECT rush.actor_id() AS actor_id)) OR (cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['MEMBER'::rush.member_role, 'BOARD'::rush.member_role,
    'PANEL'::rush.member_role,
    'OWNER'::rush.member_role]) AS actor_cycles_with_role)) OR (cycle_id IN ( SELECT rush.actor_application_cycle_ids() AS actor_application_cycle_ids))));

GRANT SELECT ON TABLE "rush"."buddy_slots" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."buddy_slots" TO "postgres", "service_role";
