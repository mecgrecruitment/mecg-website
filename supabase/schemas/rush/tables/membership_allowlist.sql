CREATE TABLE "rush"."membership_allowlist" (
  "email"      text                     NOT NULL,
  "cycle_id"   text,
  "note"       text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "claimed_at" timestamp with time zone,
  "claimed_by" uuid,
  CONSTRAINT "membership_allowlist_email_check" CHECK (((email = lower(btrim(email))) AND ((char_length(email) >= 3) AND (char_length(email) <= 254)))),
  CONSTRAINT "membership_allowlist_pkey" PRIMARY KEY (email),
  CONSTRAINT "membership_allowlist_claimed_by_fkey" FOREIGN KEY (claimed_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "membership_allowlist_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."membership_allowlist"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."membership_allowlist"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."membership_allowlist"
  ADD COLUMN "role" rush.member_role NOT NULL;

ALTER TABLE "rush"."membership_allowlist"
  ADD CONSTRAINT "membership_allowlist_role_check" CHECK ((role <> 'OWNER'::rush.member_role));

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."membership_allowlist" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.membership_allowlist FROM authenticated;
