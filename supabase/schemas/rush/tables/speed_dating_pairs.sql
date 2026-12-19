CREATE TABLE "rush"."speed_dating_pairs" (
  "id"           text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "round_id"     text                     NOT NULL,
  "label"        text                     NOT NULL,
  "status"       text                     NOT NULL DEFAULT 'DRAFT'::text,
  "created_by"   uuid                     NOT NULL,
  "published_at" timestamp with time zone,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "session"      smallint                 NOT NULL DEFAULT 1,
  "table_number" integer,
  CONSTRAINT "speed_dating_pairs_created_by_fkey" FOREIGN KEY (created_by) REFERENCES rush.profiles(id) ON DELETE RESTRICT,
  CONSTRAINT "speed_dating_pairs_id_round_id_key" UNIQUE (id, round_id),
  CONSTRAINT "speed_dating_pairs_label_check" CHECK (((char_length(TRIM(BOTH FROM label)) >= 1) AND (char_length(TRIM(BOTH FROM label)) <= 80))),
  CONSTRAINT "speed_dating_pairs_pkey" PRIMARY KEY (id),
  CONSTRAINT "speed_dating_pairs_round_id_fkey" FOREIGN KEY (round_id) REFERENCES rush.rounds(id) ON DELETE CASCADE,
  CONSTRAINT "speed_dating_pairs_round_id_label_key" UNIQUE (round_id, label),
  CONSTRAINT "speed_dating_pairs_session_check" CHECK (((session >= 1) AND (session <= 4))),
  CONSTRAINT "speed_dating_pairs_status_check" CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PUBLISHED'::text]))),
  CONSTRAINT "speed_dating_pairs_table_number_check" CHECK (((table_number >= 1) AND (table_number <= 99)))
);

ALTER TABLE "rush"."speed_dating_pairs"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."speed_dating_pairs"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX speed_dating_pairs_round_status_idx ON rush.speed_dating_pairs USING btree (round_id, status, label);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."speed_dating_pairs" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.speed_dating_pairs FROM authenticated;
