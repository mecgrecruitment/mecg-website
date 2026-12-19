CREATE TABLE "rush"."placements" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "profile_id"  uuid,
  "person_name" text                     NOT NULL DEFAULT ''::text,
  "kind"        text                     NOT NULL,
  "year"        integer                  NOT NULL,
  "employer"    text                     NOT NULL,
  "role"        text                     NOT NULL DEFAULT ''::text,
  "city_key"    text                     NOT NULL,
  "created_by"  uuid,
  "revision"    integer                  NOT NULL DEFAULT 1,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "placements_check" CHECK (((profile_id IS NULL) = (person_name <> ''::text))),
  CONSTRAINT "placements_city_key_check" CHECK (((city_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text) AND (char_length(city_key) <= 60))),
  CONSTRAINT "placements_employer_check" CHECK ((((char_length(employer) >= 1) AND (char_length(employer) <= 120)) AND (employer !~ '^\s|\s$'::text))),
  CONSTRAINT "placements_kind_check" CHECK ((kind = ANY (ARRAY['INTERNSHIP'::text, 'FULL_TIME'::text]))),
  CONSTRAINT "placements_person_name_check" CHECK (((char_length(person_name) <= 120) AND (person_name !~ '^\s|\s$'::text))),
  CONSTRAINT "placements_pkey" PRIMARY KEY (id),
  CONSTRAINT "placements_revision_check" CHECK ((revision >= 1)),
  CONSTRAINT "placements_role_check" CHECK (((char_length(role) <= 120) AND (role !~ '^\s|\s$'::text))),
  CONSTRAINT "placements_year_check" CHECK (((year >= 2015) AND (year <= 2100))),
  CONSTRAINT "placements_created_by_fkey" FOREIGN KEY (created_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "placements_profile_id_fkey" FOREIGN KEY (profile_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."placements"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."placements"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX placements_profile_idx ON rush.placements USING btree (profile_id);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."placements" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.placements FROM authenticated;
