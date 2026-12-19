CREATE TABLE "rush"."reminders_sent" (
  "id"           text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "kind"         text                     NOT NULL,
  "subject_id"   text                     NOT NULL,
  "recipient_id" uuid                     NOT NULL,
  "sent_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "reminders_sent_kind_check" CHECK (((char_length(TRIM(BOTH FROM kind)) >= 1) AND (char_length(TRIM(BOTH FROM kind)) <= 60))),
  CONSTRAINT "reminders_sent_kind_subject_id_recipient_id_key" UNIQUE (kind, subject_id, recipient_id),
  CONSTRAINT "reminders_sent_pkey" PRIMARY KEY (id),
  CONSTRAINT "reminders_sent_recipient_id_fkey" FOREIGN KEY (recipient_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."reminders_sent"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."reminders_sent"
  FORCE ROW LEVEL SECURITY;

CREATE TRIGGER schedule_reminder_after_legacy_release
  AFTER DELETE ON rush.reminders_sent
  FOR EACH ROW
  WHEN ((old.kind = ANY (ARRAY['APPLICATION_DRAFT'::text, 'EVALUATION_DUE'::text])))
  EXECUTE FUNCTION rush.schedule_reminder_change();

GRANT SELECT ON TABLE "rush"."reminders_sent" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."reminders_sent" TO "postgres", "service_role";
