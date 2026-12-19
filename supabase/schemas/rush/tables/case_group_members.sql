CREATE TABLE "rush"."case_group_members" (
  "group_id"       text NOT NULL,
  "application_id" text NOT NULL,
  CONSTRAINT "case_group_members_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "case_group_members_pkey" PRIMARY KEY (group_id, application_id),
  CONSTRAINT "case_group_members_group_id_fkey" FOREIGN KEY (group_id) REFERENCES rush.case_groups(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."case_group_members"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."case_group_members"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "group_members_read" ON "rush"."case_group_members"
  FOR SELECT
  TO "authenticated"
  USING (((application_id IN ( SELECT rush.actor_owned_application_ids() AS actor_owned_application_ids)) OR (EXISTS ( SELECT 1
   FROM rush.case_groups g
  WHERE
    ((g.id = case_group_members.group_id) AND (g.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role,
    'MEMBER'::rush.member_role, 'PANEL'::rush.member_role]) AS actor_cycles_with_role)))))));

GRANT SELECT ON TABLE "rush"."case_group_members" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."case_group_members" TO "postgres", "service_role";
