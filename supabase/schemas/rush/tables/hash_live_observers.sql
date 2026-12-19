CREATE TABLE "rush"."hash_live_observers" (
  "seat"         smallint NOT NULL,
  "email_sha256" text     NOT NULL,
  "observer_id"  uuid,
  CONSTRAINT "hash_live_observers_email_sha256_check" CHECK ((length(email_sha256) = 64)),
  CONSTRAINT "hash_live_observers_email_sha256_key" UNIQUE (email_sha256),
  CONSTRAINT "hash_live_observers_observer_id_key" UNIQUE (observer_id),
  CONSTRAINT "hash_live_observers_pkey" PRIMARY KEY (seat),
  CONSTRAINT "hash_live_observers_seat_check" CHECK ((seat = ANY (ARRAY[1, 2]))),
  CONSTRAINT "hash_live_observers_observer_id_fkey" FOREIGN KEY (observer_id) REFERENCES rush.profiles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."hash_live_observers"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."hash_live_observers"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."hash_live_observers" TO "postgres";

REVOKE ALL ON TABLE rush.hash_live_observers FROM authenticated;

REVOKE ALL ON TABLE rush.hash_live_observers FROM service_role;
