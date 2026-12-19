CREATE TABLE "rush"."interest_signups" (
  "id"         text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"   text                     NOT NULL,
  "name"       text                     NOT NULL,
  "email"      text                     NOT NULL,
  "uniqname"   text,
  "class_year" text,
  "how_heard"  text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "interest_signups_cycle_id_email_key" UNIQUE (cycle_id, email),
  CONSTRAINT "interest_signups_email_check" CHECK (((char_length(TRIM(BOTH FROM email)) >= 3) AND (char_length(TRIM(BOTH FROM email)) <= 254))),
  CONSTRAINT "interest_signups_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 120))),
  CONSTRAINT "interest_signups_pkey" PRIMARY KEY (id),
  CONSTRAINT "interest_signups_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."interest_signups"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."interest_signups"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "interest_board_read" ON "rush"."interest_signups"
  FOR SELECT
  TO "authenticated"
  USING ((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)));

GRANT SELECT ON TABLE "rush"."interest_signups" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."interest_signups" TO "postgres", "service_role";
