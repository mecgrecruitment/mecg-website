CREATE TABLE "rush"."staffing_availability" (
  "cycle_id"              text                     NOT NULL,
  "user_id"               uuid                     NOT NULL,
  "weekly_hours"          integer                  NOT NULL,
  "skills"                text[]                   NOT NULL DEFAULT '{}'::text[],
  "preferred_project_ids" text[]                   NOT NULL DEFAULT '{}'::text[],
  "notes"                 text                     NOT NULL DEFAULT ''::text,
  "revision"              integer                  NOT NULL DEFAULT 1,
  "updated_at"            timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "staffing_availability_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE,
  CONSTRAINT "staffing_availability_notes_check" CHECK ((char_length(notes) <= 500)),
  CONSTRAINT "staffing_availability_pkey" PRIMARY KEY (cycle_id, user_id),
  CONSTRAINT "staffing_availability_preferred_project_ids_check" CHECK ((cardinality(preferred_project_ids) <= 3)),
  CONSTRAINT "staffing_availability_revision_check" CHECK ((revision >= 1)),
  CONSTRAINT "staffing_availability_skills_check" CHECK ((cardinality(skills) <= 12)),
  CONSTRAINT "staffing_availability_user_id_fkey" FOREIGN KEY (user_id) REFERENCES rush.profiles(id) ON DELETE CASCADE,
  CONSTRAINT "staffing_availability_weekly_hours_check" CHECK (((weekly_hours >= 0) AND (weekly_hours <= 40)))
);

ALTER TABLE "rush"."staffing_availability"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."staffing_availability"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."staffing_availability" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.staffing_availability FROM authenticated;
