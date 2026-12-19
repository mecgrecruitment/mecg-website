CREATE TABLE "rush"."alumni_listings" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "profile_id"    uuid                     NOT NULL,
  "grad_term"     text                     NOT NULL DEFAULT ''::text,
  "major"         text                     NOT NULL DEFAULT ''::text,
  "employer"      text                     NOT NULL DEFAULT ''::text,
  "job_title"     text                     NOT NULL DEFAULT ''::text,
  "location"      text                     NOT NULL DEFAULT ''::text,
  "linkedin_url"  text                     NOT NULL DEFAULT ''::text,
  "contact_email" text                     NOT NULL DEFAULT ''::text,
  "note"          text                     NOT NULL DEFAULT ''::text,
  "revision"      integer                  NOT NULL DEFAULT 1,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "alumni_listings_contact_email_check"
    CHECK
    (((contact_email = ''::text) OR ((char_length(contact_email) <= 254) AND (contact_email ~
    '^[^][:space:]@?&,;%"<>()[\\/]+@[^][:space:]@?&,;%"<>()[\\/]+\.[^][:space:]@?&,;%"<>()[\\/]+$'::text)))),
  CONSTRAINT "alumni_listings_employer_check" CHECK (((char_length(employer) <= 120) AND (employer !~ '^\s|\s$'::text))),
  CONSTRAINT "alumni_listings_grad_term_check" CHECK (((char_length(grad_term) <= 40) AND (grad_term !~ '^\s|\s$'::text))),
  CONSTRAINT "alumni_listings_job_title_check" CHECK (((char_length(job_title) <= 120) AND (job_title !~ '^\s|\s$'::text))),
  CONSTRAINT "alumni_listings_linkedin_url_check"
    CHECK (((linkedin_url = ''::text) OR ((char_length(linkedin_url) <= 300) AND (linkedin_url ~* '^https://([a-z0-9-]+\.)?linkedin\.com/[^[:space:]]*$'::text)))),
  CONSTRAINT "alumni_listings_location_check" CHECK (((char_length(location) <= 120) AND (location !~ '^\s|\s$'::text))),
  CONSTRAINT "alumni_listings_major_check" CHECK (((char_length(major) <= 120) AND (major !~ '^\s|\s$'::text))),
  CONSTRAINT "alumni_listings_note_check" CHECK (((char_length(note) <= 500) AND (note !~ '^\s|\s$'::text))),
  CONSTRAINT "alumni_listings_pkey" PRIMARY KEY (id),
  CONSTRAINT "alumni_listings_profile_id_key" UNIQUE (profile_id),
  CONSTRAINT "alumni_listings_revision_check" CHECK ((revision >= 1)),
  CONSTRAINT "alumni_listings_profile_id_fkey" FOREIGN KEY (profile_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."alumni_listings"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."alumni_listings"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."alumni_listings" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.alumni_listings FROM authenticated;
