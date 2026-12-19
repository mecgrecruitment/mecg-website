CREATE TABLE "rush"."clerk_webhook_identity_state" (
  "issuer"          text                     NOT NULL,
  "subject"         text                     NOT NULL,
  "last_event_at"   timestamp with time zone NOT NULL,
  "last_event_type" text                     NOT NULL,
  "last_event_id"   text                     NOT NULL,
  "updated_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "clerk_webhook_identity_state_last_event_id_fkey" FOREIGN KEY (last_event_id) REFERENCES rush.clerk_webhook_events(event_id),
  CONSTRAINT "clerk_webhook_identity_state_last_event_type_check" CHECK ((last_event_type = ANY (ARRAY['user.created'::text, 'user.updated'::text, 'user.deleted'::text]))),
  CONSTRAINT "clerk_webhook_identity_state_pkey" PRIMARY KEY (issuer, subject)
);

ALTER TABLE "rush"."clerk_webhook_identity_state"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."clerk_webhook_identity_state"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."clerk_webhook_identity_state" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.clerk_webhook_identity_state FROM authenticated;
