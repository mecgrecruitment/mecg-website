CREATE TABLE "rush"."state_transitions" (
  "machine"         text NOT NULL,
  "from_state"      text NOT NULL,
  "to_state"        text NOT NULL,
  "capability"      text NOT NULL,
  "readiness_check" text,
  CONSTRAINT "state_transitions_capability_check" CHECK ((capability ~ '^[A-Z][A-Z_]*$'::text)),
  CONSTRAINT "state_transitions_check" CHECK ((from_state <> to_state)),
  CONSTRAINT "state_transitions_machine_check" CHECK ((machine = ANY (ARRAY['cycle'::text, 'round'::text, 'screening_round'::text, 'application'::text]))),
  CONSTRAINT "state_transitions_pkey" PRIMARY KEY (machine, from_state, to_state),
  CONSTRAINT "state_transitions_readiness_check_check"
    CHECK
    ((readiness_check = ANY (ARRAY['cycle_open'::text, 'cycle_rounds_closed'::text, 'round_open'::text, 'round_close'::text, 'speed_dating_enrolled'::text,
    'group_case_setup'::text])))
);

ALTER TABLE "rush"."state_transitions"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."state_transitions"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "state_transitions_read" ON "rush"."state_transitions"
  FOR SELECT
  TO "authenticated", "service_role"
  USING (true);

GRANT SELECT ON TABLE "rush"."state_transitions" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."state_transitions" TO "postgres";

REVOKE ALL ON TABLE "rush"."state_transitions" FROM "service_role";

GRANT SELECT ON TABLE "rush"."state_transitions" TO "service_role";
