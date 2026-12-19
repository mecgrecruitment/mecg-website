CREATE TABLE "rush"."rush_cycles" (
  "id"                             text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "name"                           text                     NOT NULL,
  "opens_at"                       timestamp with time zone,
  "closes_at"                      timestamp with time zone,
  "created_at"                     timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"                     timestamp with time zone NOT NULL DEFAULT now(),
  "hash_quorum"                    integer                  NOT NULL DEFAULT 5,
  "hash_stage"                     text,
  "hash_presenting_application_id" text,
  CONSTRAINT "rush_cycles_check" CHECK (((closes_at IS NULL) OR (opens_at IS NULL) OR (closes_at > opens_at))),
  CONSTRAINT "rush_cycles_hash_quorum_check" CHECK (((hash_quorum >= 1) AND (hash_quorum <= 500))),
  CONSTRAINT "rush_cycles_hash_stage_check" CHECK ((hash_stage = ANY (ARRAY['APPLICATION'::text, 'SPEED_DATING'::text, 'GROUP_CASE'::text]))),
  CONSTRAINT "rush_cycles_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 160))),
  CONSTRAINT "rush_cycles_pkey" PRIMARY KEY (id)
);

ALTER TABLE "rush"."rush_cycles"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."rush_cycles"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."rush_cycles"
  ADD COLUMN "status" rush.cycle_status NOT NULL DEFAULT 'DRAFT'::rush.cycle_status;

CREATE UNIQUE INDEX rush_cycles_one_non_terminal_idx ON rush.rush_cycles USING btree ((true))
  WHERE (status = ANY (ARRAY['DRAFT'::rush.cycle_status, 'OPEN'::rush.cycle_status, 'IN_PROCESS'::rush.cycle_status, 'DECISION_LOCK'::rush.cycle_status]));

CREATE TRIGGER end_hash_ballot_openings
  BEFORE UPDATE OF hash_stage, status ON rush.rush_cycles
  FOR EACH ROW
  EXECUTE FUNCTION rush.end_hash_ballot_openings();

CREATE TRIGGER rush_cycles_set_updated_at
  BEFORE UPDATE ON rush.rush_cycles
  FOR EACH ROW
  EXECUTE FUNCTION rush.set_updated_at();

CREATE TRIGGER rush_cycles_status_guard
  BEFORE UPDATE OF status ON rush.rush_cycles
  FOR EACH ROW
  WHEN ((old.status IS DISTINCT FROM new.status))
  EXECUTE FUNCTION rush.guard_status_write();

CREATE TRIGGER schedule_reminder_on_cycle_window
  AFTER UPDATE OF status, closes_at ON rush.rush_cycles
  FOR EACH ROW
  WHEN (((new.status = 'OPEN'::rush.cycle_status) AND ((old.status IS DISTINCT FROM new.status) OR (old.closes_at IS DISTINCT FROM new.closes_at))))
  EXECUTE FUNCTION rush.schedule_reminder_change();

CREATE POLICY "cycles_read_participant" ON "rush"."rush_cycles"
  FOR SELECT
  TO "authenticated"
  USING
    (((id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) OR (id IN ( SELECT rush.actor_application_cycle_ids() AS
    actor_application_cycle_ids)) OR
    (id IN ( SELECT rush.actor_cycles_with_role(ARRAY['MEMBER'::rush.member_role, 'BOARD'::rush.member_role, 'PANEL'::rush.member_role, 'OWNER'::rush.member_role]) AS
    actor_cycles_with_role))));

GRANT SELECT ON TABLE "rush"."rush_cycles" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."rush_cycles" TO "postgres", "service_role";
