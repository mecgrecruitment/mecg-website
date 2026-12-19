CREATE TABLE "rush"."rubrics" (
  "id"                        text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "round_id"                  text                     NOT NULL,
  "version"                   integer                  NOT NULL,
  "frozen_at"                 timestamp with time zone,
  "created_at"                timestamp with time zone NOT NULL DEFAULT now(),
  "minimum_observed_criteria" integer                  NOT NULL DEFAULT 3,
  CONSTRAINT "rubrics_minimum_observed_criteria_check" CHECK (((minimum_observed_criteria >= 1) AND (minimum_observed_criteria <= 20))),
  CONSTRAINT "rubrics_pkey" PRIMARY KEY (id),
  CONSTRAINT "rubrics_round_id_fkey" FOREIGN KEY (round_id) REFERENCES rush.rounds(id) ON DELETE CASCADE,
  CONSTRAINT "rubrics_round_id_version_key" UNIQUE (round_id, VERSION),
  CONSTRAINT "rubrics_version_check" CHECK ((version > 0))
);

ALTER TABLE "rush"."rubrics"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."rubrics"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "rubrics_read_cycle_member" ON "rush"."rubrics"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM rush.rounds r
  WHERE
    ((r.id = rubrics.round_id) AND (r.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['MEMBER'::rush.member_role, 'BOARD'::rush.member_role, 'PANEL'::rush.member_role,
    'OWNER'::rush.member_role, 'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role))))));

CREATE POLICY "rubrics_read_cycle_participant" ON "rush"."rubrics"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM rush.rounds r
  WHERE
    ((r.id = rubrics.round_id) AND ((r.cycle_id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) OR (r.cycle_id IN ( SELECT
    rush.actor_application_cycle_ids() AS actor_application_cycle_ids)))))));

GRANT SELECT ON TABLE "rush"."rubrics" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."rubrics" TO "postgres", "service_role";
