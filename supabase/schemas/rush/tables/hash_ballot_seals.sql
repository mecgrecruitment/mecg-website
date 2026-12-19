CREATE TABLE "rush"."hash_ballot_seals" (
  "application_id" text                     NOT NULL,
  "stage"          text                     NOT NULL,
  "quorum"         integer                  NOT NULL,
  "yes_count"      integer                  NOT NULL,
  "no_count"       integer                  NOT NULL,
  "unsure_count"   integer                  NOT NULL,
  "revealed_at"    timestamp with time zone,
  CONSTRAINT "hash_ballot_seals_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "hash_ballot_seals_application_id_stage_fkey" FOREIGN KEY (application_id, stage) REFERENCES rush.hash_ballot_openings(application_id, stage),
  CONSTRAINT "hash_ballot_seals_check" CHECK ((((yes_count + no_count) + unsure_count) >= quorum)),
  CONSTRAINT "hash_ballot_seals_no_count_check" CHECK ((no_count >= 0)),
  CONSTRAINT "hash_ballot_seals_pkey" PRIMARY KEY (application_id, stage),
  CONSTRAINT "hash_ballot_seals_quorum_check" CHECK ((quorum > 0)),
  CONSTRAINT "hash_ballot_seals_stage_check" CHECK ((stage = ANY (ARRAY['APPLICATION'::text, 'SPEED_DATING'::text, 'GROUP_CASE'::text, 'FINAL'::text]))),
  CONSTRAINT "hash_ballot_seals_unsure_count_check" CHECK ((unsure_count >= 0)),
  CONSTRAINT "hash_ballot_seals_yes_count_check" CHECK ((yes_count >= 0))
);

ALTER TABLE "rush"."hash_ballot_seals"
  ENABLE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."hash_ballot_seals" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.hash_ballot_seals FROM authenticated;
