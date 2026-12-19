CREATE TABLE "rush"."screening_batches" (
  "id"                      text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "cycle_id"                text                     NOT NULL,
  "rubric_id"               text                     NOT NULL,
  "status"                  text                     NOT NULL DEFAULT 'DRAFT'::text,
  "reviews_per_application" integer                  NOT NULL DEFAULT 3,
  "seed_commitment"         text,
  "created_by"              uuid                     NOT NULL,
  "published_at"            timestamp with time zone,
  "frozen_at"               timestamp with time zone,
  "created_at"              timestamp with time zone NOT NULL DEFAULT now(),
  "released_at"             timestamp with time zone,
  CONSTRAINT "screening_batches_created_by_fkey" FOREIGN KEY (created_by) REFERENCES rush.profiles(id),
  CONSTRAINT "screening_batches_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE,
  CONSTRAINT "screening_batches_cycle_id_key" UNIQUE (cycle_id),
  CONSTRAINT "screening_batches_pkey" PRIMARY KEY (id),
  CONSTRAINT "screening_batches_reviews_per_application_check" CHECK ((reviews_per_application = 3)),
  CONSTRAINT "screening_batches_rubric_id_fkey" FOREIGN KEY (rubric_id) REFERENCES rush.rubrics(id),
  CONSTRAINT "screening_batches_status_check" CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PUBLISHED'::text, 'FROZEN'::text])))
);

ALTER TABLE "rush"."screening_batches"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."screening_batches"
  FORCE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE "rush"."screening_batches" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."screening_batches" TO "postgres", "service_role";
