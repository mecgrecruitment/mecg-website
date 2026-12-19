CREATE TABLE "rush"."group_case_write_revisions" (
  "round_id"         text  NOT NULL,
  "application_id"   text  NOT NULL,
  "evaluator_id"     uuid  NOT NULL,
  "revision"         uuid  NOT NULL,
  "mutation_id"      uuid  NOT NULL,
  "payload"          jsonb NOT NULL,
  "confirmed_result" jsonb NOT NULL,
  CONSTRAINT "group_case_write_revisions_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "group_case_write_revisions_pkey" PRIMARY KEY (round_id, application_id, evaluator_id),
  CONSTRAINT "group_case_write_revisions_evaluator_id_fkey" FOREIGN KEY (evaluator_id) REFERENCES rush.profiles(id) ON DELETE CASCADE,
  CONSTRAINT "group_case_write_revisions_round_id_fkey" FOREIGN KEY (round_id) REFERENCES rush.rounds(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."group_case_write_revisions"
  ENABLE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."group_case_write_revisions" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.group_case_write_revisions FROM authenticated;
