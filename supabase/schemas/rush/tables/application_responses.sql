CREATE TABLE "rush"."application_responses" (
  "id"                  text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "application_id"      text                     NOT NULL,
  "question_key"        text                     NOT NULL,
  "question_text"       text                     NOT NULL,
  "response_text"       text                     NOT NULL,
  "created_at"          timestamp with time zone NOT NULL DEFAULT now(),
  "question_word_limit" integer,
  CONSTRAINT "application_responses_application_id_question_key_key" UNIQUE (application_id, question_key),
  CONSTRAINT "application_responses_pkey" PRIMARY KEY (id),
  CONSTRAINT "application_responses_question_word_limit_check" CHECK (((question_word_limit IS NULL) OR ((question_word_limit >= 1) AND (question_word_limit <= 2000)))),
  CONSTRAINT "application_responses_response_text_check" CHECK (((char_length(TRIM(BOTH FROM response_text)) >= 1) AND (char_length(TRIM(BOTH FROM response_text)) <= 8000))),
  CONSTRAINT "application_responses_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."application_responses"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."application_responses"
  FORCE ROW LEVEL SECURITY;

CREATE TRIGGER application_response_word_limit_guard
  BEFORE INSERT OR UPDATE OF response_text, question_key, application_id ON rush.application_responses
  FOR EACH ROW
  EXECUTE FUNCTION rush.enforce_application_response_word_limit();

CREATE POLICY "responses_read_owner_or_board" ON "rush"."application_responses"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM rush.applications a
  WHERE
    ((a.id = application_responses.application_id) AND ((a.id IN ( SELECT rush.actor_owned_application_ids() AS actor_owned_application_ids)) OR (a.cycle_id IN ( SELECT
    rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role))) AND
    (NOT ((a.id IN ( SELECT rush.actor_conflicted_application_ids() AS actor_conflicted_application_ids)) AND (a.cycle_id IN ( SELECT
    rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role))))))));

GRANT SELECT ON TABLE "rush"."application_responses" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."application_responses" TO "postgres", "service_role";
