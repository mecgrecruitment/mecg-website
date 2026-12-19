CREATE TABLE "rush"."hash_pending_presenters" (
  "cycle_id"       text NOT NULL,
  "application_id" text NOT NULL,
  CONSTRAINT "hash_pending_presenters_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "hash_pending_presenters_pkey" PRIMARY KEY (cycle_id),
  CONSTRAINT "hash_pending_presenters_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."hash_pending_presenters"
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "hash_pending_presenters_staff_read" ON "rush"."hash_pending_presenters"
  FOR SELECT
  TO "authenticated"
  USING ((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'PANEL'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)));

GRANT SELECT ON TABLE "rush"."hash_pending_presenters" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."hash_pending_presenters" TO "postgres", "service_role";
