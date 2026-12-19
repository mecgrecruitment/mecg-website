CREATE TABLE "rush"."hash_ballot_openings" (
  "application_id" text NOT NULL,
  "stage"          text NOT NULL,
  CONSTRAINT "hash_ballot_openings_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "hash_ballot_openings_pkey" PRIMARY KEY (application_id, stage),
  CONSTRAINT "hash_ballot_openings_stage_check" CHECK ((stage = ANY (ARRAY['APPLICATION'::text, 'SPEED_DATING'::text, 'GROUP_CASE'::text, 'FINAL'::text])))
);

ALTER TABLE "rush"."hash_ballot_openings"
  ENABLE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."hash_ballot_openings" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.hash_ballot_openings FROM authenticated;
