CREATE TABLE "rush"."notification_outbox" (
  "id"                       text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"                 text                     NOT NULL,
  "application_id"           text                     NOT NULL,
  "decision_id"              text,
  "recipient"                text                     NOT NULL,
  "template_key"             text                     NOT NULL,
  "template_version"         integer                  NOT NULL DEFAULT 1,
  "status"                   text                     NOT NULL DEFAULT 'PENDING'::text,
  "attempt_count"            integer                  NOT NULL DEFAULT 0,
  "max_attempts"             integer                  NOT NULL DEFAULT 5,
  "last_error_category"      text,
  "next_attempt_at"          timestamp with time zone NOT NULL DEFAULT now(),
  "last_attempt_at"          timestamp with time zone,
  "provider_message_id"      text,
  "idempotency_key"          text                     NOT NULL,
  "created_at"               timestamp with time zone NOT NULL DEFAULT now(),
  "sent_at"                  timestamp with time zone,
  "event_id"                 text,
  "round_participation_id"   text,
  "evaluation_assignment_id" text,
  CONSTRAINT "notification_outbox_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE RESTRICT,
  CONSTRAINT "notification_outbox_assignment_recipient_key" UNIQUE (evaluation_assignment_id, template_key, template_version),
  CONSTRAINT "notification_outbox_attempt_count_check" CHECK (((attempt_count >= 0) AND (attempt_count <= 25))),
  CONSTRAINT "notification_outbox_decision_id_fkey" FOREIGN KEY (decision_id) REFERENCES rush.decisions(id) ON DELETE RESTRICT,
  CONSTRAINT "notification_outbox_decision_id_template_key_template_versi_key" UNIQUE (decision_id, template_key, template_version),
  CONSTRAINT "notification_outbox_evaluation_assignment_id_fkey" FOREIGN KEY (evaluation_assignment_id) REFERENCES rush.evaluation_assignments(id) ON DELETE RESTRICT,
  CONSTRAINT "notification_outbox_event_id_fkey" FOREIGN KEY (event_id) REFERENCES rush.events(id) ON DELETE RESTRICT,
  CONSTRAINT "notification_outbox_event_recipient_key" UNIQUE (event_id, application_id, template_key, template_version),
  CONSTRAINT "notification_outbox_idempotency_key_check" CHECK (((char_length(idempotency_key) >= 8) AND (char_length(idempotency_key) <= 200))),
  CONSTRAINT "notification_outbox_idempotency_key_key" UNIQUE (idempotency_key),
  CONSTRAINT "notification_outbox_last_error_category_check" CHECK (((last_error_category IS NULL) OR (char_length(last_error_category) <= 60))),
  CONSTRAINT "notification_outbox_max_attempts_check" CHECK (((max_attempts >= 1) AND (max_attempts <= 25))),
  CONSTRAINT "notification_outbox_one_source_check"
    CHECK
    ((((template_key = 'APPLICATION_RECEIVED'::text) AND (num_nonnulls(decision_id, event_id, round_participation_id, evaluation_assignment_id) = 0)) OR ((template_key <>
    'APPLICATION_RECEIVED'::text) AND (num_nonnulls(decision_id, event_id, round_participation_id, evaluation_assignment_id) = 1)))),
  CONSTRAINT "notification_outbox_participation_recipient_key" UNIQUE (round_participation_id, template_key, template_version),
  CONSTRAINT "notification_outbox_pkey" PRIMARY KEY (id),
  CONSTRAINT "notification_outbox_provider_message_id_check" CHECK (((provider_message_id IS NULL) OR (char_length(provider_message_id) <= 200))),
  CONSTRAINT "notification_outbox_recipient_check" CHECK (((char_length(TRIM(BOTH FROM recipient)) >= 3) AND (char_length(TRIM(BOTH FROM recipient)) <= 254))),
  CONSTRAINT "notification_outbox_status_check" CHECK ((status = ANY (ARRAY['PENDING'::text, 'PROCESSING'::text, 'SENT'::text, 'FAILED'::text]))),
  CONSTRAINT "notification_outbox_template_key_check"
    CHECK
    ((template_key = ANY (ARRAY['APPLICATION_RECEIVED'::text, 'DECISION_RELEASED'::text, 'EVENT_CANCELLED'::text, 'SPEED_DATING_INVITATION'::text, 'EVALUATION_ASSIGNED'::text]))),
  CONSTRAINT "notification_outbox_template_version_check" CHECK ((template_version > 0)),
  CONSTRAINT "notification_outbox_round_participation_id_fkey" FOREIGN KEY (round_participation_id) REFERENCES rush.round_participations(id) ON DELETE RESTRICT,
  CONSTRAINT "notification_outbox_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE RESTRICT
);

ALTER TABLE "rush"."notification_outbox"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."notification_outbox"
  FORCE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX notification_outbox_application_receipt_key ON rush.notification_outbox USING btree (application_id, template_key, template_version)
  WHERE (template_key = 'APPLICATION_RECEIVED'::text);

CREATE INDEX notification_outbox_cycle_status_idx ON rush.notification_outbox USING btree (cycle_id, status, created_at DESC);

CREATE INDEX notification_outbox_due_idx ON rush.notification_outbox USING btree (next_attempt_at, created_at)
  WHERE (status = ANY (ARRAY['PENDING'::text, 'PROCESSING'::text]));

CREATE TRIGGER notification_outbox_enqueue_job
  AFTER INSERT ON rush.notification_outbox
  FOR EACH ROW
  EXECUTE FUNCTION rush.notification_outbox_enqueue();

CREATE POLICY "notification_outbox_read_board" ON "rush"."notification_outbox"
  FOR SELECT
  TO "authenticated"
  USING ((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)));

GRANT SELECT ON TABLE "rush"."notification_outbox" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."notification_outbox" TO "postgres", "service_role";
