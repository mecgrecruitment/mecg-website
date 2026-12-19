CREATE TABLE "rush"."clerk_webhook_events" (
  "event_id"     text                     NOT NULL,
  "event_type"   text                     NOT NULL,
  "issuer"       text                     NOT NULL,
  "subject"      text                     NOT NULL,
  "occurred_at"  timestamp with time zone NOT NULL,
  "outcome"      text                     NOT NULL,
  "processed_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "clerk_webhook_events_event_id_check" CHECK (((event_id = TRIM(BOTH FROM event_id)) AND (event_id <> ''::text))),
  CONSTRAINT "clerk_webhook_events_event_type_check" CHECK ((event_type = ANY (ARRAY['user.created'::text, 'user.updated'::text, 'user.deleted'::text]))),
  CONSTRAINT "clerk_webhook_events_outcome_check" CHECK ((outcome = ANY (ARRAY['APPLIED'::text, 'STALE'::text]))),
  CONSTRAINT "clerk_webhook_events_pkey" PRIMARY KEY (event_id)
);

ALTER TABLE "rush"."clerk_webhook_events"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."clerk_webhook_events"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."clerk_webhook_events" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.clerk_webhook_events FROM authenticated;
