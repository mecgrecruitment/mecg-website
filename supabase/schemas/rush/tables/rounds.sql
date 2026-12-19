CREATE TABLE "rush"."rounds" (
  "id"         text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"   text                     NOT NULL,
  "kind"       text                     NOT NULL,
  "name"       text                     NOT NULL,
  "weight"     integer                  NOT NULL,
  "opens_at"   timestamp with time zone,
  "closes_at"  timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "rounds_check" CHECK (((closes_at IS NULL) OR (opens_at IS NULL) OR (closes_at > opens_at))),
  CONSTRAINT "rounds_cycle_id_kind_key" UNIQUE (cycle_id, kind),
  CONSTRAINT "rounds_kind_check" CHECK (((char_length(TRIM(BOTH FROM kind)) >= 1) AND (char_length(TRIM(BOTH FROM kind)) <= 80))),
  CONSTRAINT "rounds_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 160))),
  CONSTRAINT "rounds_pkey" PRIMARY KEY (id),
  CONSTRAINT "rounds_weight_check" CHECK (((weight >= 0) AND (weight <= 100))),
  CONSTRAINT "rounds_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."rounds"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."rounds"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."rounds"
  ADD COLUMN "status" rush.round_status NOT NULL DEFAULT 'DRAFT'::rush.round_status;

CREATE TRIGGER rounds_set_updated_at
  BEFORE UPDATE ON rush.rounds
  FOR EACH ROW
  EXECUTE FUNCTION rush.set_updated_at();

CREATE TRIGGER rounds_status_guard
  BEFORE UPDATE OF status ON rush.rounds
  FOR EACH ROW
  WHEN ((old.status IS DISTINCT FROM new.status))
  EXECUTE FUNCTION rush.guard_status_write();

CREATE TRIGGER schedule_reminder_on_round_window
  AFTER UPDATE OF status, closes_at ON rush.rounds
  FOR EACH ROW
  WHEN (((new.status = 'ACTIVE'::rush.round_status) AND ((old.status IS DISTINCT FROM new.status) OR (old.closes_at IS DISTINCT FROM new.closes_at))))
  EXECUTE FUNCTION rush.schedule_reminder_change();

CREATE POLICY "rounds_read_cycle_member" ON "rush"."rounds"
  FOR SELECT
  TO "authenticated"
  USING
    ((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['MEMBER'::rush.member_role, 'BOARD'::rush.member_role, 'PANEL'::rush.member_role, 'OWNER'::rush.member_role,
    'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role)));

CREATE POLICY "rounds_read_cycle_participant" ON "rush"."rounds"
  FOR SELECT
  TO "authenticated"
  USING
    (((cycle_id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) OR (cycle_id IN ( SELECT
    rush.actor_application_cycle_ids() AS actor_application_cycle_ids))));

GRANT SELECT ON TABLE "rush"."rounds" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."rounds" TO "postgres", "service_role";
