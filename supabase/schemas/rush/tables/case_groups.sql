CREATE TABLE "rush"."case_groups" (
  "id"         text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"   text                     NOT NULL,
  "name"       text                     NOT NULL,
  "prompt"     text                     NOT NULL DEFAULT ''::text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "case_groups_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 80))),
  CONSTRAINT "case_groups_pkey" PRIMARY KEY (id),
  CONSTRAINT "case_groups_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."case_groups"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."case_groups"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX case_groups_cycle_id_idx ON rush.case_groups USING btree (cycle_id);

CREATE POLICY "groups_read" ON "rush"."case_groups"
  FOR SELECT
  TO "authenticated"
  USING
    (((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['MEMBER'::rush.member_role, 'BOARD'::rush.member_role, 'PANEL'::rush.member_role, 'OWNER'::rush.member_role]) AS
    actor_cycles_with_role)) OR (cycle_id IN ( SELECT rush.actor_application_cycle_ids() AS actor_application_cycle_ids))));

GRANT SELECT ON TABLE "rush"."case_groups" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."case_groups" TO "postgres", "service_role";
