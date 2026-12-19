CREATE TABLE "rush"."link_visits" (
  "source" text    NOT NULL,
  "day"    date    NOT NULL,
  "visits" integer NOT NULL DEFAULT 0,
  CONSTRAINT "link_visits_pkey" PRIMARY KEY (source, day),
  CONSTRAINT "link_visits_source_check" CHECK ((source ~ '^[a-z0-9][a-z0-9-]{0,47}$'::text)),
  CONSTRAINT "link_visits_visits_check" CHECK ((visits >= 0))
);

ALTER TABLE "rush"."link_visits"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."link_visits"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "link_visits_board_read" ON "rush"."link_visits"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) actor_cycles_with_role(actor_cycles_with_role))));

GRANT SELECT ON TABLE "rush"."link_visits" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."link_visits" TO "postgres", "service_role";
