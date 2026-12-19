CREATE TABLE "rush"."auth_identities" (
  "issuer"      text                     NOT NULL,
  "subject"     text                     NOT NULL,
  "app_user_id" uuid                     NOT NULL,
  "disabled_at" timestamp with time zone,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "auth_identities_issuer_app_user_id_key" UNIQUE (issuer, app_user_id),
  CONSTRAINT "auth_identities_issuer_check" CHECK (((issuer = TRIM(TRAILING '/'::text FROM TRIM(BOTH FROM issuer))) AND (issuer <> ''::text))),
  CONSTRAINT "auth_identities_pkey" PRIMARY KEY (issuer, subject),
  CONSTRAINT "auth_identities_subject_check" CHECK (((subject = TRIM(BOTH FROM subject)) AND (subject <> ''::text))),
  CONSTRAINT "auth_identities_app_user_id_fkey" FOREIGN KEY (app_user_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."auth_identities"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."auth_identities"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."auth_identities" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.auth_identities FROM authenticated;
