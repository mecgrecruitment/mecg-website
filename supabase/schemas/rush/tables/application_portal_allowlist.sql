CREATE TABLE "rush"."application_portal_allowlist" (
  "email"      text                     NOT NULL,
  "note"       text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "application_portal_allowlist_pkey" PRIMARY KEY (email)
);

ALTER TABLE "rush"."application_portal_allowlist"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."application_portal_allowlist"
  FORCE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE "rush"."application_portal_allowlist" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."application_portal_allowlist" TO "postgres", "service_role";

COMMENT ON TABLE "rush"."application_portal_allowlist" IS 'Non-empty = application portal restricted to these emails. Empty = open to everyone. Delete all rows to reopen.';
