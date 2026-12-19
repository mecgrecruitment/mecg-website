CREATE TABLE "rush"."provisioning_incidents" (
  "id"                     uuid                     NOT NULL,
  "cycle_id"               text                     NOT NULL,
  "requested_by"           uuid                     NOT NULL,
  "email"                  text                     NOT NULL,
  "clerk_user_id"          text,
  "app_user_id"            uuid,
  "phase"                  text                     NOT NULL,
  "clerk_cleanup_failed"   boolean                  NOT NULL,
  "profile_cleanup_failed" boolean                  NOT NULL,
  "created_at"             timestamp with time zone NOT NULL DEFAULT now(),
  "resolved_at"            timestamp with time zone,
  "resolved_by"            uuid,
  CONSTRAINT "provisioning_incidents_clerk_user_id_check"
    CHECK (((clerk_user_id IS NULL) OR ((clerk_user_id = TRIM(BOTH FROM clerk_user_id)) AND ((char_length(clerk_user_id) >= 1) AND (char_length(clerk_user_id) <= 200))))),
  CONSTRAINT "provisioning_incidents_email_check" CHECK (((email = TRIM(BOTH FROM email)) AND ((char_length(email) >= 3) AND (char_length(email) <= 320)))),
  CONSTRAINT "provisioning_incidents_phase_check" CHECK ((phase = ANY (ARRAY['CREATE_ACCOUNT'::text, 'IDENTITY_LINK'::text, 'MEMBERSHIP_GRANT'::text]))),
  CONSTRAINT "provisioning_incidents_pkey" PRIMARY KEY (id),
  CONSTRAINT "provisioning_incidents_requested_by_fkey" FOREIGN KEY (requested_by) REFERENCES rush.profiles(id) ON DELETE RESTRICT,
  CONSTRAINT "provisioning_incidents_resolution_pair" CHECK (((resolved_at IS NULL) = (resolved_by IS NULL))),
  CONSTRAINT "provisioning_incidents_resolved_by_fkey" FOREIGN KEY (resolved_by) REFERENCES rush.profiles(id) ON DELETE RESTRICT,
  CONSTRAINT "provisioning_incidents_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE RESTRICT
);

ALTER TABLE "rush"."provisioning_incidents"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."provisioning_incidents"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX provisioning_incidents_cycle_created_idx ON rush.provisioning_incidents USING btree (cycle_id, created_at DESC);

CREATE POLICY "provisioning_incidents_owner_read" ON "rush"."provisioning_incidents"
  FOR SELECT
  TO "authenticated"
  USING ((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['OWNER'::rush.member_role]) AS actor_cycles_with_role)));

GRANT SELECT ON TABLE "rush"."provisioning_incidents" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."provisioning_incidents" TO "postgres";

REVOKE ALL ON TABLE rush.provisioning_incidents FROM service_role;

REVOKE ALL ("app_user_id") ON TABLE "rush"."provisioning_incidents" FROM "service_role";

GRANT INSERT ("app_user_id") ON TABLE "rush"."provisioning_incidents" TO "service_role";

REVOKE ALL ("clerk_cleanup_failed") ON TABLE "rush"."provisioning_incidents" FROM "service_role";

GRANT INSERT ("clerk_cleanup_failed") ON TABLE "rush"."provisioning_incidents" TO "service_role";

REVOKE ALL ("clerk_user_id") ON TABLE "rush"."provisioning_incidents" FROM "service_role";

GRANT INSERT ("clerk_user_id") ON TABLE "rush"."provisioning_incidents" TO "service_role";

REVOKE ALL ("cycle_id") ON TABLE "rush"."provisioning_incidents" FROM "service_role";

GRANT INSERT ("cycle_id") ON TABLE "rush"."provisioning_incidents" TO "service_role";

REVOKE ALL ("email") ON TABLE "rush"."provisioning_incidents" FROM "service_role";

GRANT INSERT ("email") ON TABLE "rush"."provisioning_incidents" TO "service_role";

REVOKE ALL ("id") ON TABLE "rush"."provisioning_incidents" FROM "service_role";

GRANT INSERT ("id") ON TABLE "rush"."provisioning_incidents" TO "service_role";

REVOKE ALL ("phase") ON TABLE "rush"."provisioning_incidents" FROM "service_role";

GRANT INSERT ("phase") ON TABLE "rush"."provisioning_incidents" TO "service_role";

REVOKE ALL ("profile_cleanup_failed") ON TABLE "rush"."provisioning_incidents" FROM "service_role";

GRANT INSERT ("profile_cleanup_failed") ON TABLE "rush"."provisioning_incidents" TO "service_role";

REVOKE ALL ("requested_by") ON TABLE "rush"."provisioning_incidents" FROM "service_role";

GRANT INSERT ("requested_by") ON TABLE "rush"."provisioning_incidents" TO "service_role";
