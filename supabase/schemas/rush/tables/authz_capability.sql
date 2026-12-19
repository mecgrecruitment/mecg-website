CREATE TABLE "rush"."authz_capability" (
  "capability"                text    NOT NULL,
  "blocked_when_cycle_closed" boolean NOT NULL DEFAULT false,
  CONSTRAINT "authz_capability_capability_check" CHECK ((capability ~ '^[A-Z][A-Z_]*$'::text))
);

ALTER TABLE "rush"."authz_capability"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."authz_capability"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."authz_capability"
  ADD COLUMN "role" rush.member_role NOT NULL;

ALTER TABLE "rush"."authz_capability"
  ADD CONSTRAINT "authz_capability_pkey" PRIMARY KEY (ROLE, capability);

CREATE POLICY "authz_capability_read" ON "rush"."authz_capability"
  FOR SELECT
  TO "authenticated"
  USING (true);

GRANT SELECT ON TABLE "rush"."authz_capability" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."authz_capability" TO "postgres", "service_role";
