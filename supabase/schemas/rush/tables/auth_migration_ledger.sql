CREATE TABLE "rush"."auth_migration_ledger" (
  "source_user_id"   uuid                     NOT NULL,
  "expected_email"   text                     NOT NULL,
  "provider_subject" text,
  "status"           text                     NOT NULL DEFAULT 'PREPARED'::text,
  "prepared_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "linked_at"        timestamp with time zone,
  "updated_at"       timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "auth_migration_ledger_expected_email_check"
    CHECK (((expected_email = lower(TRIM(BOTH FROM expected_email))) AND ((char_length(expected_email) >= 3) AND (char_length(expected_email) <= 254)))),
  CONSTRAINT "auth_migration_ledger_pkey" PRIMARY KEY (source_user_id),
  CONSTRAINT "auth_migration_ledger_provider_subject_key" UNIQUE (provider_subject),
  CONSTRAINT "auth_migration_ledger_status_check" CHECK ((status = ANY (ARRAY['PREPARED'::text, 'LINKED'::text, 'FAILED'::text]))),
  CONSTRAINT "auth_migration_ledger_source_user_id_fkey" FOREIGN KEY (source_user_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."auth_migration_ledger"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."auth_migration_ledger"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."auth_migration_ledger" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.auth_migration_ledger FROM authenticated;
