CREATE TABLE "rush"."profiles" (
  "id"             uuid                     NOT NULL,
  "display_name"   text                     NOT NULL,
  "active"         boolean                  NOT NULL DEFAULT true,
  "created_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "grad_term"      text,
  "major"          text,
  "position_title" text,
  "bio"            text,
  "primary_email"  text,
  CONSTRAINT "profiles_bio_check" CHECK (((bio IS NULL) OR (char_length(bio) <= 1000))),
  CONSTRAINT "profiles_display_name_check" CHECK (((char_length(TRIM(BOTH FROM display_name)) >= 1) AND (char_length(TRIM(BOTH FROM display_name)) <= 120))),
  CONSTRAINT "profiles_grad_term_check" CHECK (((grad_term IS NULL) OR ((char_length(TRIM(BOTH FROM grad_term)) >= 1) AND (char_length(TRIM(BOTH FROM grad_term)) <= 40)))),
  CONSTRAINT "profiles_major_check" CHECK (((major IS NULL) OR ((char_length(TRIM(BOTH FROM major)) >= 1) AND (char_length(TRIM(BOTH FROM major)) <= 120)))),
  CONSTRAINT "profiles_pkey" PRIMARY KEY (id),
  CONSTRAINT "profiles_position_title_check"
    CHECK (((position_title IS NULL) OR ((char_length(TRIM(BOTH FROM position_title)) >= 1) AND (char_length(TRIM(BOTH FROM position_title)) <= 120)))),
  CONSTRAINT "profiles_primary_email_normalized"
    CHECK (((primary_email IS NULL) OR ((primary_email = lower(TRIM(BOTH FROM primary_email))) AND ((char_length(primary_email) >= 3) AND (char_length(primary_email) <= 254)))))
);

ALTER TABLE "rush"."profiles"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."profiles"
  FORCE ROW LEVEL SECURITY;

CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON rush.profiles
  FOR EACH ROW
  EXECUTE FUNCTION rush.set_updated_at();

CREATE TRIGGER schedule_reminder_on_recipient_change
  AFTER UPDATE OF active, primary_email ON rush.profiles
  FOR EACH ROW
  WHEN ((new.active AND (new.primary_email IS NOT NULL) AND ((old.active IS DISTINCT FROM new.active) OR (old.primary_email IS DISTINCT FROM new.primary_email))))
  EXECUTE FUNCTION rush.schedule_reminder_change();

CREATE POLICY "profiles_read_cycle_colleagues" ON "rush"."profiles"
  FOR SELECT
  TO "authenticated"
  USING ((id IN ( SELECT rush.actor_readable_colleague_ids() AS actor_readable_colleague_ids)));

CREATE POLICY "profiles_read_self" ON "rush"."profiles"
  FOR SELECT
  TO "authenticated"
  USING ((id = ( SELECT rush.actor_id() AS actor_id)));

GRANT SELECT ON TABLE "rush"."profiles" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."profiles" TO "postgres", "service_role";
