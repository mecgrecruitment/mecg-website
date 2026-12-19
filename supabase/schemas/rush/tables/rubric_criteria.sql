CREATE TABLE "rush"."rubric_criteria" (
  "id"          text    NOT NULL DEFAULT (gen_random_uuid())::text,
  "rubric_id"   text    NOT NULL,
  "key"         text    NOT NULL,
  "name"        text    NOT NULL,
  "description" text    NOT NULL DEFAULT ''::text,
  "weight"      integer NOT NULL,
  "required"    boolean NOT NULL DEFAULT false,
  "position"    integer NOT NULL,
  CONSTRAINT "rubric_criteria_key_check" CHECK ((key ~ '^[a-z][a-z0-9_]*$'::text)),
  CONSTRAINT "rubric_criteria_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 120))),
  CONSTRAINT "rubric_criteria_pkey" PRIMARY KEY (id),
  CONSTRAINT "rubric_criteria_position_check" CHECK (("position" >= 0)),
  CONSTRAINT "rubric_criteria_rubric_id_key_key" UNIQUE (rubric_id, key),
  CONSTRAINT "rubric_criteria_rubric_id_position_key" UNIQUE (rubric_id, "position"),
  CONSTRAINT "rubric_criteria_weight_check" CHECK (((weight > 0) AND (weight <= 100))),
  CONSTRAINT "rubric_criteria_rubric_id_fkey" FOREIGN KEY (rubric_id) REFERENCES rush.rubrics(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."rubric_criteria"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."rubric_criteria"
  FORCE ROW LEVEL SECURITY;

CREATE TRIGGER protect_screening_assessment_criterion
  BEFORE DELETE OR UPDATE OF id ON rush.rubric_criteria
  FOR EACH ROW
  EXECUTE FUNCTION rush.protect_screening_assessment_criterion();

CREATE POLICY "rubric_criteria_read_cycle_member" ON "rush"."rubric_criteria"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (rush.rubrics ru
     JOIN rush.rounds r ON ((r.id = ru.round_id)))
  WHERE
    ((ru.id = rubric_criteria.rubric_id) AND (r.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['MEMBER'::rush.member_role, 'BOARD'::rush.member_role,
    'PANEL'::rush.member_role, 'OWNER'::rush.member_role, 'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role))))));

CREATE POLICY "rubric_criteria_read_cycle_participant" ON "rush"."rubric_criteria"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (rush.rubrics ru
     JOIN rush.rounds r ON ((r.id = ru.round_id)))
  WHERE
    ((ru.id = rubric_criteria.rubric_id) AND ((r.cycle_id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) OR (r.cycle_id
    IN ( SELECT rush.actor_application_cycle_ids() AS actor_application_cycle_ids)))))));

GRANT SELECT ON TABLE "rush"."rubric_criteria" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."rubric_criteria" TO "postgres", "service_role";
