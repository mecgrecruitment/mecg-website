CREATE TABLE "rush"."speed_dating_pair_members" (
  "pair_id"        text     NOT NULL,
  "round_id"       text     NOT NULL,
  "application_id" text     NOT NULL,
  "position"       smallint NOT NULL,
  "session"        smallint NOT NULL DEFAULT 1,
  CONSTRAINT "speed_dating_pair_members_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE RESTRICT,
  CONSTRAINT "speed_dating_pair_members_pair_id_position_key" UNIQUE (pair_id, "position"),
  CONSTRAINT "speed_dating_pair_members_pkey" PRIMARY KEY (pair_id, application_id),
  CONSTRAINT "speed_dating_pair_members_position_check" CHECK ((("position" >= 1) AND ("position" <= 3))),
  CONSTRAINT "speed_dating_pair_members_pair_id_round_id_fkey" FOREIGN KEY (pair_id, round_id) REFERENCES rush.speed_dating_pairs(id, round_id) ON DELETE CASCADE
);

ALTER TABLE "rush"."speed_dating_pair_members"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."speed_dating_pair_members"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX speed_dating_pair_members_round_application_idx ON rush.speed_dating_pair_members USING btree (round_id, application_id);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."speed_dating_pair_members" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.speed_dating_pair_members FROM authenticated;
