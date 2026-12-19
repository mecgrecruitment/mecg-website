CREATE TABLE "rush"."coffee_chat_requests" (
  "id"           text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"     text                     NOT NULL,
  "name"         text                     NOT NULL,
  "email"        text                     NOT NULL,
  "uniqname"     text,
  "major"        text,
  "topics"       text,
  "availability" text,
  "status"       text                     NOT NULL DEFAULT 'NEW'::text,
  "matched_with" text,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "coffee_chat_requests_availability_check" CHECK (((availability IS NULL) OR (char_length(availability) <= 300))),
  CONSTRAINT "coffee_chat_requests_cycle_id_email_key" UNIQUE (cycle_id, email),
  CONSTRAINT "coffee_chat_requests_email_check" CHECK (((char_length(TRIM(BOTH FROM email)) >= 3) AND (char_length(TRIM(BOTH FROM email)) <= 254))),
  CONSTRAINT "coffee_chat_requests_major_check" CHECK (((major IS NULL) OR (char_length(major) <= 120))),
  CONSTRAINT "coffee_chat_requests_matched_with_check" CHECK (((matched_with IS NULL) OR (char_length(matched_with) <= 120))),
  CONSTRAINT "coffee_chat_requests_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 120))),
  CONSTRAINT "coffee_chat_requests_pkey" PRIMARY KEY (id),
  CONSTRAINT "coffee_chat_requests_status_check" CHECK ((status = ANY (ARRAY['NEW'::text, 'MATCHED'::text, 'DONE'::text, 'DECLINED'::text]))),
  CONSTRAINT "coffee_chat_requests_topics_check" CHECK (((topics IS NULL) OR (char_length(topics) <= 600))),
  CONSTRAINT "coffee_chat_requests_uniqname_check" CHECK (((uniqname IS NULL) OR (char_length(uniqname) <= 40))),
  CONSTRAINT "coffee_chat_requests_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."coffee_chat_requests"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."coffee_chat_requests"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX coffee_chat_requests_cycle_status_idx ON rush.coffee_chat_requests USING btree (cycle_id, status, created_at);

CREATE POLICY "coffee_chat_requests_board_read" ON "rush"."coffee_chat_requests"
  FOR SELECT
  TO "authenticated"
  USING ((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)));

GRANT SELECT ON TABLE "rush"."coffee_chat_requests" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."coffee_chat_requests" TO "postgres", "service_role";
