CREATE TABLE "rush"."member_standing_settings" (
  "cycle_id"           text                     NOT NULL,
  "min_attendance_pct" integer                  NOT NULL DEFAULT 50,
  "min_projects"       integer                  NOT NULL DEFAULT 1,
  "require_onboarding" boolean                  NOT NULL DEFAULT true,
  "revision"           integer                  NOT NULL DEFAULT 0,
  "updated_at"         timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by"         uuid,
  CONSTRAINT "member_standing_settings_min_attendance_pct_check" CHECK (((min_attendance_pct >= 0) AND (min_attendance_pct <= 100))),
  CONSTRAINT "member_standing_settings_min_projects_check" CHECK (((min_projects >= 0) AND (min_projects <= 10))),
  CONSTRAINT "member_standing_settings_pkey" PRIMARY KEY (cycle_id),
  CONSTRAINT "member_standing_settings_revision_check" CHECK ((revision >= 0)),
  CONSTRAINT "member_standing_settings_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "member_standing_settings_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."member_standing_settings"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."member_standing_settings"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."member_standing_settings" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.member_standing_settings FROM authenticated;
