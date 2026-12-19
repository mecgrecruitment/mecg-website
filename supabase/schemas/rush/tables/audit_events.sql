CREATE TABLE "rush"."audit_events" (
  "id"          bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "actor_id"    uuid,
  "cycle_id"    text,
  "action"      text                     NOT NULL,
  "resource"    text                     NOT NULL,
  "resource_id" text,
  "metadata"    jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "audit_events_action_check" CHECK (((char_length(action) >= 1) AND (char_length(action) <= 120))),
  CONSTRAINT "audit_events_pkey" PRIMARY KEY (id),
  CONSTRAINT "audit_events_resource_check" CHECK (((char_length(resource) >= 1) AND (char_length(resource) <= 120))),
  CONSTRAINT "audit_events_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "audit_events_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."audit_events"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."audit_events"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX audit_events_actor_created_idx ON rush.audit_events USING btree (actor_id, created_at DESC);

CREATE INDEX audit_events_cycle_created_idx ON rush.audit_events USING btree (cycle_id, created_at DESC);

CREATE TRIGGER audit_events_append_only
  BEFORE DELETE OR UPDATE ON rush.audit_events
  FOR EACH ROW
  EXECUTE FUNCTION rush.prevent_audit_mutation();

CREATE POLICY "audit_events_read_internal" ON "rush"."audit_events"
  FOR SELECT
  TO "authenticated"
  USING
    (((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)) OR ((cycle_id IN ( SELECT
    rush.actor_cycles_with_capability('AUDIT_READ'::text) AS actor_cycles_with_capability)) AND
    (resource = ANY (ARRAY['Application'::text, 'EvaluationAssignment'::text, 'Event'::text, 'EventSlot'::text, 'Checkin'::text, 'CaseGroup'::text, 'ScreeningBatch'::text,
    'ScreeningPacket'::text, 'ScreeningAssignment'::text])))));

GRANT SELECT ON TABLE "rush"."audit_events" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."audit_events" TO "postgres", "service_role";
