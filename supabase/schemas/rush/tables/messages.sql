CREATE TABLE "rush"."messages" (
  "id"             text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"       text,
  "application_id" text,
  "recipient"      text                     NOT NULL,
  "subject"        text                     NOT NULL,
  "kind"           text                     NOT NULL,
  "delivered"      boolean                  NOT NULL DEFAULT false,
  "created_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "source_job_id"  uuid,
  CONSTRAINT "messages_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE SET NULL,
  CONSTRAINT "messages_kind_check" CHECK (((char_length(TRIM(BOTH FROM kind)) >= 1) AND (char_length(TRIM(BOTH FROM kind)) <= 60))),
  CONSTRAINT "messages_pkey" PRIMARY KEY (id),
  CONSTRAINT "messages_recipient_check" CHECK (((char_length(TRIM(BOTH FROM recipient)) >= 3) AND (char_length(TRIM(BOTH FROM recipient)) <= 254))),
  CONSTRAINT "messages_source_job_id_key" UNIQUE (source_job_id),
  CONSTRAINT "messages_subject_check" CHECK (((char_length(TRIM(BOTH FROM subject)) >= 1) AND (char_length(TRIM(BOTH FROM subject)) <= 200))),
  CONSTRAINT "messages_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."messages"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."messages"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX messages_application_created_idx ON rush.messages USING btree (application_id, created_at DESC);

CREATE INDEX messages_cycle_created_idx ON rush.messages USING btree (cycle_id, created_at DESC);

CREATE POLICY "messages_read_internal" ON "rush"."messages"
  FOR SELECT
  TO "authenticated"
  USING
    (((cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'PANEL'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)) OR
    (EXISTS ( SELECT 1
   FROM (rush.applications a
     JOIN rush.pnms p ON ((p.id = a.pnm_id)))
  WHERE ((a.id = messages.application_id) AND (p.auth_user_id = ( SELECT rush.actor_id() AS actor_id)))))));

GRANT SELECT ON TABLE "rush"."messages" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."messages" TO "postgres", "service_role";
