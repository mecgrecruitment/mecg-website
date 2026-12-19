CREATE TABLE "rush"."interview_rating_keys" (
  "id"                text NOT NULL,
  "assessment_source" text NOT NULL DEFAULT 'evaluation'::text,
  "assessment_id"     text NOT NULL,
  "criterion_id"      text NOT NULL,
  CONSTRAINT "interview_rating_keys_assessment_id_criterion_id_key" UNIQUE (assessment_id, criterion_id),
  CONSTRAINT "interview_rating_keys_assessment_source_assessment_id_fkey" FOREIGN KEY (assessment_source, assessment_id) REFERENCES rush.assessments(source, source_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "interview_rating_keys_assessment_source_check" CHECK ((assessment_source = 'evaluation'::text)),
  CONSTRAINT "interview_rating_keys_pkey" PRIMARY KEY (id),
  CONSTRAINT "interview_rating_keys_criterion_id_fkey" FOREIGN KEY (criterion_id) REFERENCES rush.rubric_criteria(id)
);

ALTER TABLE "rush"."interview_rating_keys"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."interview_rating_keys"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX interview_rating_keys_criterion ON rush.interview_rating_keys USING btree (criterion_id);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."interview_rating_keys" TO "postgres";

REVOKE ALL ON TABLE rush.interview_rating_keys FROM authenticated;

REVOKE ALL ON TABLE rush.interview_rating_keys FROM service_role;
