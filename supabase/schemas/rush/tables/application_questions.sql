CREATE TABLE "rush"."application_questions" (
  "id"         text    NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"   text    NOT NULL,
  "key"        text    NOT NULL,
  "prompt"     text    NOT NULL,
  "input_type" text    NOT NULL DEFAULT 'long_text'::text,
  "required"   boolean NOT NULL DEFAULT true,
  "sort_order" integer NOT NULL DEFAULT 0,
  "options"    jsonb   NOT NULL DEFAULT '[]'::jsonb,
  "word_limit" integer,
  CONSTRAINT "application_questions_cycle_id_key_key" UNIQUE (cycle_id, key),
  CONSTRAINT "application_questions_input_type_check" CHECK ((input_type = ANY (ARRAY['short_text'::text, 'long_text'::text, 'url'::text, 'select'::text]))),
  CONSTRAINT "application_questions_key_check" CHECK ((key ~ '^[a-z][a-z0-9_]*$'::text)),
  CONSTRAINT "application_questions_pkey" PRIMARY KEY (id),
  CONSTRAINT "application_questions_prompt_check" CHECK (((char_length(TRIM(BOTH FROM prompt)) >= 1) AND (char_length(TRIM(BOTH FROM prompt)) <= 2000))),
  CONSTRAINT "application_questions_word_limit_check" CHECK (((word_limit IS NULL) OR ((word_limit >= 1) AND (word_limit <= 2000)))),
  CONSTRAINT "application_questions_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."application_questions"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."application_questions"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "questions_read_authenticated" ON "rush"."application_questions"
  FOR SELECT
  TO "authenticated"
  USING
    (((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['MEMBER'::rush.member_role, 'BOARD'::rush.member_role, 'PANEL'::rush.member_role, 'OWNER'::rush.member_role]) AS
    actor_cycles_with_role)) OR (EXISTS ( SELECT 1
   FROM rush.rush_cycles c
  WHERE ((c.id = application_questions.cycle_id) AND (c.status = 'OPEN'::rush.cycle_status))))));

GRANT SELECT ON TABLE "rush"."application_questions" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."application_questions" TO "postgres", "service_role";
