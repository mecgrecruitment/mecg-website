CREATE TABLE "rush"."pnms" (
  "id"                  text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "auth_user_id"        uuid,
  "name"                text                     NOT NULL,
  "contact"             text                     NOT NULL,
  "normalized_contact"  text                     NOT NULL,
  "created_at"          timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"          timestamp with time zone NOT NULL DEFAULT now(),
  "preferred_name"      text,
  "phone"               text,
  "class_year"          text,
  "major"               text,
  "linkedin_url"        text,
  "uniqname"            text,
  "college"             text,
  "grad_term"           text,
  "accessibility_notes" text,
  CONSTRAINT "pnms_accessibility_notes_check" CHECK (((accessibility_notes IS NULL) OR (char_length(accessibility_notes) <= 2000))),
  CONSTRAINT "pnms_auth_user_id_key" UNIQUE (auth_user_id),
  CONSTRAINT "pnms_class_year_check"
    CHECK (((class_year IS NULL) OR (class_year = ANY (ARRAY['FIRST_YEAR'::text, 'SOPHOMORE'::text, 'JUNIOR'::text, 'SENIOR'::text, 'GRADUATE'::text])))),
  CONSTRAINT "pnms_college_check" CHECK (((college IS NULL) OR ((char_length(TRIM(BOTH FROM college)) >= 1) AND (char_length(TRIM(BOTH FROM college)) <= 80)))),
  CONSTRAINT "pnms_contact_check" CHECK (((char_length(TRIM(BOTH FROM contact)) >= 3) AND (char_length(TRIM(BOTH FROM contact)) <= 254))),
  CONSTRAINT "pnms_grad_term_check" CHECK (((grad_term IS NULL) OR ((char_length(TRIM(BOTH FROM grad_term)) >= 1) AND (char_length(TRIM(BOTH FROM grad_term)) <= 40)))),
  CONSTRAINT "pnms_linkedin_url_check"
    CHECK (((linkedin_url IS NULL) OR ((char_length(TRIM(BOTH FROM linkedin_url)) >= 8) AND (char_length(TRIM(BOTH FROM linkedin_url)) <= 400)))),
  CONSTRAINT "pnms_major_check" CHECK (((major IS NULL) OR ((char_length(TRIM(BOTH FROM major)) >= 1) AND (char_length(TRIM(BOTH FROM major)) <= 120)))),
  CONSTRAINT "pnms_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 120))),
  CONSTRAINT "pnms_normalized_contact_check" CHECK ((normalized_contact = lower(TRIM(BOTH FROM normalized_contact)))),
  CONSTRAINT "pnms_normalized_contact_key" UNIQUE (normalized_contact),
  CONSTRAINT "pnms_phone_check" CHECK (((phone IS NULL) OR ((char_length(TRIM(BOTH FROM phone)) >= 7) AND (char_length(TRIM(BOTH FROM phone)) <= 32)))),
  CONSTRAINT "pnms_pkey" PRIMARY KEY (id),
  CONSTRAINT "pnms_preferred_name_check"
    CHECK (((preferred_name IS NULL) OR ((char_length(TRIM(BOTH FROM preferred_name)) >= 1) AND (char_length(TRIM(BOTH FROM preferred_name)) <= 80)))),
  CONSTRAINT "pnms_uniqname_check" CHECK (((uniqname IS NULL) OR (uniqname ~ '^[a-z][a-z0-9]{1,15}$'::text))),
  CONSTRAINT "pnms_auth_user_id_fkey" FOREIGN KEY (auth_user_id) REFERENCES rush.profiles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."pnms"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."pnms"
  FORCE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX pnms_uniqname_lower_idx ON rush.pnms USING btree (lower(uniqname))
  WHERE (uniqname IS NOT NULL);

CREATE TRIGGER pnms_set_updated_at
  BEFORE UPDATE ON rush.pnms
  FOR EACH ROW
  EXECUTE FUNCTION rush.set_updated_at();

CREATE TRIGGER schedule_reminder_on_applicant_link
  AFTER UPDATE OF auth_user_id ON rush.pnms
  FOR EACH ROW
  WHEN ((old.auth_user_id IS DISTINCT FROM new.auth_user_id))
  EXECUTE FUNCTION rush.schedule_reminder_change();

CREATE POLICY "pnms_read_internal" ON "rush"."pnms"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM rush.applications a
  WHERE ((a.pnm_id = pnms.id) AND (NOT (EXISTS ( SELECT 1
           FROM rush.conflict_declarations c
          WHERE ((c.application_id = a.id) AND (c.declarer_id = ( SELECT rush.actor_id() AS actor_id)))))) AND
            ((a.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'PANEL'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role))
            OR
            ((a.cycle_id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) AND (NOT COALESCE((a.cycle_id IN ( SELECT
            rush.actor_active_screening_reviewer_cycles() AS actor_active_screening_reviewer_cycles)), false))) OR ((EXISTS ( SELECT 1
           FROM rush.evaluation_assignments ea
          WHERE ((ea.application_id = a.id) AND (ea.evaluator_id = ( SELECT rush.actor_id() AS actor_id))))) AND
            (NOT COALESCE((a.cycle_id IN ( SELECT rush.actor_active_screening_reviewer_cycles() AS actor_active_screening_reviewer_cycles)), false))))))));

CREATE POLICY "pnms_read_self" ON "rush"."pnms"
  FOR SELECT
  TO "authenticated"
  USING ((auth_user_id = ( SELECT rush.actor_id() AS actor_id)));

GRANT SELECT ON TABLE "rush"."pnms" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."pnms" TO "postgres", "service_role";
