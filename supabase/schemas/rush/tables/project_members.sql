CREATE TABLE "rush"."project_members" (
  "project_id" text NOT NULL,
  "user_id"    uuid NOT NULL,
  "role_label" text NOT NULL DEFAULT ''::text,
  CONSTRAINT "project_members_pkey" PRIMARY KEY (project_id, user_id),
  CONSTRAINT "project_members_role_label_check" CHECK ((char_length(role_label) <= 120)),
  CONSTRAINT "project_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES rush.profiles(id) ON DELETE CASCADE,
  CONSTRAINT "project_members_project_id_fkey" FOREIGN KEY (project_id) REFERENCES rush.projects(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."project_members"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."project_members"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "project_members_read_internal" ON "rush"."project_members"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (rush.memberships m
     JOIN rush.profiles p ON ((p.id = m.user_id)))
  WHERE ((m.user_id = rush.actor_id()) AND m.active AND p.active))));

GRANT SELECT ON TABLE "rush"."project_members" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."project_members" TO "postgres", "service_role";
