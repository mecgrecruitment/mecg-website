CREATE TABLE "rush"."retention_policies" (
  "category"    text                     NOT NULL,
  "keep_months" integer,
  "revision"    integer                  NOT NULL DEFAULT 1,
  "updated_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by"  uuid,
  CONSTRAINT "retention_policies_category_check" CHECK ((category = ANY (ARRAY['member_tool_records'::text, 'audit_events'::text]))),
  CONSTRAINT "retention_policies_keep_months_check" CHECK (((keep_months >= 1) AND (keep_months <= 240))),
  CONSTRAINT "retention_policies_pkey" PRIMARY KEY (category),
  CONSTRAINT "retention_policies_revision_check" CHECK ((revision >= 1)),
  CONSTRAINT "retention_policies_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES rush.profiles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."retention_policies"
  ENABLE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."retention_policies" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.retention_policies FROM authenticated;
