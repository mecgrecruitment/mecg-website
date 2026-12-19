CREATE TABLE "rush"."org_roles" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "person_id"  uuid                     NOT NULL,
  "role"       text                     NOT NULL,
  "term_start" date                     NOT NULL DEFAULT CURRENT_DATE,
  "term_end"   date,
  "granted_by" uuid,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "source"     text                     NOT NULL DEFAULT 'GRANT'::text,
  CONSTRAINT "org_roles_check" CHECK (((term_end IS NULL) OR (term_end >= term_start))),
  CONSTRAINT "org_roles_person_id_role_term_start_key" UNIQUE (person_id, ROLE, term_start),
  CONSTRAINT "org_roles_pkey" PRIMARY KEY (id),
  CONSTRAINT "org_roles_role_check" CHECK ((role = ANY (ARRAY['BOARD'::text, 'OFFICER'::text, 'OWNER'::text]))),
  CONSTRAINT "org_roles_source_check" CHECK ((source = ANY (ARRAY['GRANT'::text, 'MEMBERSHIP_BACKFILL'::text]))),
  CONSTRAINT "org_roles_granted_by_fkey" FOREIGN KEY (granted_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "org_roles_person_id_fkey" FOREIGN KEY (person_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."org_roles"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."org_roles"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX org_roles_person_idx ON rush.org_roles USING btree (person_id);

CREATE POLICY "org_roles_read" ON "rush"."org_roles"
  FOR SELECT
  TO "authenticated"
  USING (((person_id = rush.actor_id()) OR rush.org_role_has(ARRAY['OWNER'::text])));

GRANT SELECT ON TABLE "rush"."org_roles" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."org_roles" TO "postgres";

REVOKE ALL ON TABLE "rush"."org_roles" FROM "service_role";

GRANT SELECT ON TABLE "rush"."org_roles" TO "service_role";
