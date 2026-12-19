CREATE TABLE "rush"."command_receipts" (
  "actor_id"   uuid                     NOT NULL,
  "command_id" uuid                     NOT NULL,
  "command"    text                     NOT NULL,
  "result"     jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "input_hash" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "command_receipts_command_check" CHECK (((char_length(command) >= 1) AND (char_length(command) <= 120))),
  CONSTRAINT "command_receipts_input_hash_check" CHECK (((input_hash IS NULL) OR (char_length(input_hash) = 64))),
  CONSTRAINT "command_receipts_pkey" PRIMARY KEY (actor_id, command_id),
  CONSTRAINT "command_receipts_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES rush.profiles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."command_receipts"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."command_receipts"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."command_receipts" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.command_receipts FROM authenticated;
