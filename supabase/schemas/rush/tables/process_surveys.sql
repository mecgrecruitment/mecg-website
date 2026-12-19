CREATE TABLE "rush"."process_surveys" (
  "id"         text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"   text                     NOT NULL,
  "rating"     integer                  NOT NULL,
  "note"       text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "process_surveys_note_check" CHECK (((note IS NULL) OR (char_length(note) <= 2000))),
  CONSTRAINT "process_surveys_pkey" PRIMARY KEY (id),
  CONSTRAINT "process_surveys_rating_check" CHECK (((rating >= 1) AND (rating <= 5))),
  CONSTRAINT "process_surveys_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."process_surveys"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."process_surveys"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "surveys_board_read" ON "rush"."process_surveys"
  FOR SELECT
  TO "authenticated"
  USING ((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)));

GRANT SELECT ON TABLE "rush"."process_surveys" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."process_surveys" TO "postgres", "service_role";
