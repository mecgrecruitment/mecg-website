CREATE TABLE "rush"."round_participations" (
  "id"                  text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "round_id"            text                     NOT NULL,
  "application_id"      text                     NOT NULL,
  "rubric_id"           text                     NOT NULL,
  "required_evaluators" integer                  NOT NULL,
  "assignment_policy"   jsonb                    NOT NULL,
  "advanced_by"         uuid                     NOT NULL,
  "advanced_at"         timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "round_participations_advanced_by_fkey" FOREIGN KEY (advanced_by) REFERENCES rush.profiles(id) ON DELETE RESTRICT,
  CONSTRAINT "round_participations_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "round_participations_assignment_policy_check" CHECK ((jsonb_typeof(assignment_policy) = 'object'::text)),
  CONSTRAINT "round_participations_pkey" PRIMARY KEY (id),
  CONSTRAINT "round_participations_required_evaluators_check" CHECK (((required_evaluators >= 1) AND (required_evaluators <= 10))),
  CONSTRAINT "round_participations_round_id_application_id_key" UNIQUE (round_id, application_id),
  CONSTRAINT "round_participations_round_id_fkey" FOREIGN KEY (round_id) REFERENCES rush.rounds(id) ON DELETE CASCADE,
  CONSTRAINT "round_participations_rubric_id_fkey" FOREIGN KEY (rubric_id) REFERENCES rush.rubrics(id) ON DELETE RESTRICT
);

ALTER TABLE "rush"."round_participations"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."round_participations"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX round_participations_application_idx ON rush.round_participations USING btree (application_id, advanced_at DESC);

CREATE POLICY "round_participations_read_authorized" ON "rush"."round_participations"
  FOR SELECT
  TO "authenticated"
  USING (((EXISTS ( SELECT 1
   FROM rush.rounds r
  WHERE
    ((r.id = round_participations.round_id) AND (r.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'PANEL'::rush.member_role,
    'OWNER'::rush.member_role]) AS actor_cycles_with_role))))) OR (EXISTS ( SELECT 1
   FROM rush.evaluation_assignments ea
  WHERE
    ((ea.round_id = round_participations.round_id) AND (ea.application_id = round_participations.application_id) AND (ea.evaluator_id = ( SELECT rush.actor_id() AS actor_id)) AND
    (ea.status <> 'RECUSED'::rush.assignment_status)))) OR (EXISTS ( SELECT 1
   FROM (rush.applications a
     JOIN rush.pnms p ON ((p.id = a.pnm_id)))
  WHERE ((a.id = round_participations.application_id) AND (p.auth_user_id = ( SELECT rush.actor_id() AS actor_id)))))));

GRANT SELECT ON TABLE "rush"."round_participations" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."round_participations" TO "postgres", "service_role";
