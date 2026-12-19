CREATE TABLE "rush"."referrals" (
  "id"               text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"         text                     NOT NULL,
  "referrer_id"      uuid                     NOT NULL,
  "name"             text                     NOT NULL,
  "email"            text                     NOT NULL,
  "normalized_email" text                     NOT NULL,
  "year_major"       text                     NOT NULL DEFAULT ''::text,
  "reason"           text                     NOT NULL,
  "status"           text                     NOT NULL DEFAULT 'NEW'::text,
  "created_at"       timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"       timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "referrals_email_check" CHECK (((char_length(email) >= 3) AND (char_length(email) <= 255))),
  CONSTRAINT "referrals_name_check" CHECK (((char_length(name) >= 1) AND (char_length(name) <= 120))),
  CONSTRAINT "referrals_normalized_email_check" CHECK (((char_length(normalized_email) >= 3) AND (char_length(normalized_email) <= 255))),
  CONSTRAINT "referrals_pkey" PRIMARY KEY (id),
  CONSTRAINT "referrals_reason_check" CHECK (((char_length(reason) >= 1) AND (char_length(reason) <= 2000))),
  CONSTRAINT "referrals_referrer_id_fkey" FOREIGN KEY (referrer_id) REFERENCES rush.profiles(id) ON DELETE CASCADE,
  CONSTRAINT "referrals_status_check" CHECK ((status = ANY (ARRAY['NEW'::text, 'REVIEWED'::text, 'INVITED'::text, 'PASSED'::text]))),
  CONSTRAINT "referrals_year_major_check" CHECK ((char_length(year_major) <= 120)),
  CONSTRAINT "referrals_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."referrals"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."referrals"
  FORCE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX referrals_cycle_referrer_normalized_email_idx ON rush.referrals USING btree (cycle_id, referrer_id, normalized_email);

CREATE INDEX referrals_cycle_status_idx ON rush.referrals USING btree (cycle_id, status);

CREATE POLICY "referrals_read_own_or_staff" ON "rush"."referrals"
  FOR SELECT
  TO "authenticated"
  USING
    (((referrer_id = ( SELECT rush.actor_id() AS actor_id)) OR (cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'PANEL'::rush.member_role,
    'OWNER'::rush.member_role, 'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role))));

GRANT SELECT ON TABLE "rush"."referrals" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."referrals" TO "postgres", "service_role";
