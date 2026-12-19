CREATE TABLE "rush"."memberships" (
  "id"         text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "user_id"    uuid                     NOT NULL,
  "cycle_id"   text                     NOT NULL,
  "active"     boolean                  NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "revoked_at" timestamp with time zone,
  CONSTRAINT "memberships_check" CHECK (((active AND (revoked_at IS NULL)) OR (NOT active))),
  CONSTRAINT "memberships_pkey" PRIMARY KEY (id),
  CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY (user_id) REFERENCES rush.profiles(id) ON DELETE CASCADE,
  CONSTRAINT "memberships_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."memberships"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."memberships"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."memberships"
  ADD COLUMN "role" rush.member_role NOT NULL;

ALTER TABLE "rush"."memberships"
  ADD CONSTRAINT "memberships_user_id_cycle_id_role_key" UNIQUE (user_id, cycle_id, ROLE);

CREATE INDEX memberships_cycle_role_active_idx ON rush.memberships USING btree (cycle_id, ROLE)
  WHERE active;

CREATE POLICY "memberships_read_own_or_manager" ON "rush"."memberships"
  FOR SELECT
  TO "authenticated"
  USING
    (((user_id = ( SELECT rush.actor_id() AS actor_id)) OR (cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS
    actor_cycles_with_role)) OR (cycle_id IN ( SELECT rush.actor_cycles_with_capability('APPLICANT_OPERATIONS'::text) AS actor_cycles_with_capability))));

GRANT SELECT ON TABLE "rush"."memberships" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."memberships" TO "postgres", "service_role";

ALTER TABLE rush.memberships
  ADD COLUMN is_tech_chair boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT tech_chair_requires_board CHECK (NOT is_tech_chair OR role = 'BOARD');
