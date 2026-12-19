CREATE TABLE "rush"."member_onboarding_items" (
  "application_id" text                     NOT NULL,
  "item_key"       text                     NOT NULL,
  "owner_id"       uuid,
  "completed_at"   timestamp with time zone,
  "completed_by"   uuid,
  "created_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "member_onboarding_items_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "member_onboarding_items_check" CHECK (((completed_at IS NULL) = (completed_by IS NULL))),
  CONSTRAINT "member_onboarding_items_item_key_check"
    CHECK ((item_key = ANY (ARRAY['CONTACT_CONFIRMATION'::text, 'ORIENTATION'::text, 'COMMUNICATIONS_CHANNEL'::text, 'PROFILE_SETUP'::text, 'BOARD_HANDOFF'::text]))),
  CONSTRAINT "member_onboarding_items_pkey" PRIMARY KEY (application_id, item_key),
  CONSTRAINT "member_onboarding_items_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES rush.profiles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."member_onboarding_items"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."member_onboarding_items"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX member_onboarding_owner_idx ON rush.member_onboarding_items USING btree (owner_id)
  WHERE (completed_at IS NULL);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."member_onboarding_items" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.member_onboarding_items FROM authenticated;
