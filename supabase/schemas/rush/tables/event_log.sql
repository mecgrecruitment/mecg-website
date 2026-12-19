CREATE TABLE "rush"."event_log" (
  "id"             bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "occurred_at"    timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
  "actor_id"       uuid,
  "command_id"     uuid,
  "command"        text,
  "aggregate_type" text                     NOT NULL,
  "aggregate_id"   text                     NOT NULL,
  "cycle_id"       text,
  "event_type"     text                     NOT NULL,
  "data"           jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "request_id"     text,
  CONSTRAINT "event_log_aggregate_id_check" CHECK (((char_length(aggregate_id) >= 1) AND (char_length(aggregate_id) <= 200))),
  CONSTRAINT "event_log_aggregate_type_check" CHECK (((char_length(aggregate_type) >= 1) AND (char_length(aggregate_type) <= 80))),
  CONSTRAINT "event_log_command_check" CHECK (((command IS NULL) OR ((char_length(command) >= 1) AND (char_length(command) <= 120)))),
  CONSTRAINT "event_log_data_check" CHECK (((jsonb_typeof(data) = 'object'::text) AND (pg_column_size(data) <= 8192))),
  CONSTRAINT "event_log_event_type_check" CHECK (((char_length(event_type) >= 1) AND (char_length(event_type) <= 120))),
  CONSTRAINT "event_log_pkey" PRIMARY KEY (id),
  CONSTRAINT "event_log_request_id_check" CHECK (((request_id IS NULL) OR (char_length(request_id) <= 100)))
);

ALTER TABLE "rush"."event_log"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."event_log"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX event_log_aggregate_idx ON rush.event_log USING btree (aggregate_type, aggregate_id, occurred_at);

CREATE INDEX event_log_command_idx ON rush.event_log USING btree (command_id)
  WHERE (command_id IS NOT NULL);

CREATE INDEX event_log_cycle_idx ON rush.event_log USING btree (cycle_id, occurred_at DESC)
  WHERE (cycle_id IS NOT NULL);

CREATE TRIGGER event_log_append_only
  BEFORE DELETE OR UPDATE ON rush.event_log
  FOR EACH ROW
  EXECUTE FUNCTION rush.kernel_prevent_event_log_change();

CREATE TRIGGER event_log_no_truncate
  BEFORE TRUNCATE ON rush.event_log
  FOR EACH STATEMENT
  EXECUTE FUNCTION rush.kernel_prevent_event_log_change();

CREATE POLICY "event_log_read_board" ON "rush"."event_log"
  FOR SELECT
  TO "authenticated"
  USING
    (((NOT rush.event_is_restricted(aggregate_type, event_type)) AND (cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role])
    AS actor_cycles_with_role))));

CREATE POLICY "event_log_read_decisions" ON "rush"."event_log"
  FOR SELECT
  TO "authenticated"
  USING
    ((rush.event_is_restricted(aggregate_type, event_type) AND (cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['PANEL'::rush.member_role, 'OWNER'::rush.member_role]) AS
    actor_cycles_with_role)) AND
    (NOT COALESCE((rush.event_application_id(aggregate_type, aggregate_id, DATA) IN ( SELECT rush.actor_conflicted_application_ids() AS actor_conflicted_application_ids)),
    false))));

CREATE POLICY "event_log_read_org_board" ON "rush"."event_log"
  FOR SELECT
  TO "authenticated"
  USING (((cycle_id IS NULL) AND rush.org_role_has(ARRAY['BOARD'::text, 'OWNER'::text])));

GRANT SELECT ON TABLE "rush"."event_log" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."event_log" TO "postgres";

REVOKE ALL ON TABLE "rush"."event_log" FROM "service_role";

GRANT INSERT, SELECT ON TABLE "rush"."event_log" TO "service_role";
