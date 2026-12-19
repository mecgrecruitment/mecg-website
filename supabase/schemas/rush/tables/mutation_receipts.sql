CREATE TABLE "rush"."mutation_receipts" (
  "actor_id"     uuid                     NOT NULL,
  "mutation_key" text                     NOT NULL,
  "operation"    text                     NOT NULL,
  "result"       jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "mutation_receipts_mutation_key_check" CHECK (((char_length(mutation_key) >= 8) AND (char_length(mutation_key) <= 200))),
  CONSTRAINT "mutation_receipts_operation_check" CHECK (((char_length(operation) >= 1) AND (char_length(operation) <= 120))),
  CONSTRAINT "mutation_receipts_pkey" PRIMARY KEY (actor_id, mutation_key),
  CONSTRAINT "mutation_receipts_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."mutation_receipts"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."mutation_receipts"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "receipts_read_own" ON "rush"."mutation_receipts"
  FOR SELECT
  TO "authenticated"
  USING ((actor_id = ( SELECT rush.actor_id() AS actor_id)));

GRANT SELECT ON TABLE "rush"."mutation_receipts" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."mutation_receipts" TO "postgres", "service_role";
