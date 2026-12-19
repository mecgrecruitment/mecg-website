CREATE TABLE "rush"."hash_votes" (
  "id"             text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"       text                     NOT NULL,
  "application_id" text                     NOT NULL,
  "voter_id"       uuid                     NOT NULL,
  "vote"           text                     NOT NULL,
  "note"           text                     NOT NULL DEFAULT ''::text,
  "created_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "stage"          text                     NOT NULL DEFAULT 'FINAL'::text,
  CONSTRAINT "hash_votes_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "hash_votes_application_voter_stage_key" UNIQUE (application_id, voter_id, stage),
  CONSTRAINT "hash_votes_note_check" CHECK ((char_length(note) <= 1000)),
  CONSTRAINT "hash_votes_pkey" PRIMARY KEY (id),
  CONSTRAINT "hash_votes_stage_check" CHECK ((stage = ANY (ARRAY['APPLICATION'::text, 'SPEED_DATING'::text, 'GROUP_CASE'::text, 'FINAL'::text]))),
  CONSTRAINT "hash_votes_vote_check" CHECK ((vote = ANY (ARRAY['YES'::text, 'NO'::text, 'UNSURE'::text]))),
  CONSTRAINT "hash_votes_voter_id_fkey" FOREIGN KEY (voter_id) REFERENCES rush.profiles(id) ON DELETE CASCADE,
  CONSTRAINT "hash_votes_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."hash_votes"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."hash_votes"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX hash_votes_cycle_application_idx ON rush.hash_votes USING btree (cycle_id, application_id);

CREATE POLICY "hash_votes_read_own" ON "rush"."hash_votes"
  FOR SELECT
  TO "authenticated"
  USING ((voter_id = ( SELECT rush.actor_id() AS actor_id)));

GRANT SELECT ON TABLE "rush"."hash_votes" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."hash_votes" TO "postgres", "service_role";
