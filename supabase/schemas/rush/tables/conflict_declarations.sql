CREATE TABLE "rush"."conflict_declarations" (
  "id"             text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "application_id" text                     NOT NULL,
  "declarer_id"    uuid                     NOT NULL,
  "reason"         text                     NOT NULL,
  "created_at"     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "conflict_declarations_application_id_declarer_id_key" UNIQUE (application_id, declarer_id),
  CONSTRAINT "conflict_declarations_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "conflict_declarations_pkey" PRIMARY KEY (id),
  CONSTRAINT "conflict_declarations_reason_check" CHECK (((char_length(TRIM(BOTH FROM reason)) >= 1) AND (char_length(TRIM(BOTH FROM reason)) <= 2000))),
  CONSTRAINT "conflict_declarations_declarer_id_fkey" FOREIGN KEY (declarer_id) REFERENCES rush.profiles(id)
);

ALTER TABLE "rush"."conflict_declarations"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."conflict_declarations"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "conflicts_read_own_or_manager" ON "rush"."conflict_declarations"
  FOR SELECT
  TO "authenticated"
  USING (((declarer_id = ( SELECT rush.actor_id() AS actor_id)) OR (application_id IN ( SELECT rush.actor_managed_application_ids() AS actor_managed_application_ids))));

GRANT SELECT ON TABLE "rush"."conflict_declarations" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."conflict_declarations" TO "postgres", "service_role";
