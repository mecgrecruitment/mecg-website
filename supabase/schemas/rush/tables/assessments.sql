CREATE TABLE "rush"."assessments" (
  "source"           text                     NOT NULL,
  "source_id"        text                     NOT NULL,
  "assignment_id"    text                     NOT NULL,
  "cycle_id"         text                     NOT NULL,
  "round_id"         text                     NOT NULL,
  "application_id"   text                     NOT NULL,
  "reviewer_id"      uuid                     NOT NULL,
  "rubric_id"        text                     NOT NULL,
  "version"          integer,
  "ratings"          jsonb                    NOT NULL,
  "evidence"         text,
  "recommendation"   text,
  "score"            numeric,
  "session"          integer,
  "supersedes_id"    text,
  "revision"         uuid,
  "mutation_id"      uuid,
  "mutation_payload" jsonb,
  "confirmed_result" jsonb,
  "created_at"       timestamp with time zone NOT NULL,
  "updated_at"       timestamp with time zone NOT NULL,
  "submitted_at"     timestamp with time zone,
  "voided_at"        timestamp with time zone,
  CONSTRAINT "assessments_application_id_fkey" FOREIGN KEY (application_id) REFERENCES rush.applications(id) ON DELETE CASCADE,
  CONSTRAINT "assessments_pkey" PRIMARY KEY (source, source_id),
  CONSTRAINT "assessments_ratings_check" CHECK ((jsonb_typeof(ratings) = 'array'::text)),
  CONSTRAINT "assessments_source_check" CHECK ((source = ANY (ARRAY['evaluation'::text, 'evaluation_draft'::text, 'screening_review'::text, 'screening_draft'::text]))),
  CONSTRAINT "assessments_version_check" CHECK ((version > 0)),
  CONSTRAINT "interview_assessment_shape" CHECK (((source <> 'evaluation'::text) OR ((version IS
    NOT NULL) AND ((supersedes_id IS NULL) OR (supersedes_id <> source_id)) AND ((evidence IS NULL) OR (char_length(evidence) <= 10000)) AND
    ((session IS NULL) OR ((session >= 1) AND (session <= 4)))))),
  CONSTRAINT "interview_assessment_supersedes" FOREIGN KEY (source, supersedes_id) REFERENCES rush.assessments(source, source_id),
  CONSTRAINT "assessments_reviewer_id_fkey" FOREIGN KEY (reviewer_id) REFERENCES rush.profiles(id),
  CONSTRAINT "assessments_round_id_fkey" FOREIGN KEY (round_id) REFERENCES rush.rounds(id) ON DELETE CASCADE,
  CONSTRAINT "assessments_rubric_id_fkey" FOREIGN KEY (rubric_id) REFERENCES rush.rubrics(id),
  CONSTRAINT "assessments_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."assessments"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."assessments"
  FORCE ROW LEVEL SECURITY;

ALTER TABLE "rush"."assessments"
  ADD COLUMN "status" rush.evaluation_status NOT NULL;

ALTER TABLE "rush"."assessments"
  ADD CONSTRAINT "assessment_draft_shape"
    CHECK
    (((source <> ALL (ARRAY['evaluation_draft'::text, 'screening_draft'::text])) OR ((assignment_id = source_id) AND (status = 'DRAFT'::rush.evaluation_status) AND (version IS
    NULL) AND (revision IS NOT NULL) AND
CASE source
    WHEN 'evaluation_draft'::text THEN ((evidence IS NULL) OR (char_length(evidence) <= 4000))
    WHEN 'screening_draft'::text THEN ((evidence IS NOT NULL) AND (char_length(evidence) <= 6000) AND (recommendation IS
      NOT NULL) AND (recommendation = ANY (ARRAY[''::text, 'ADVANCE'::text, 'HOLD'::text, 'DECLINE'::text])))
    ELSE NULL::boolean
END)));

ALTER TABLE "rush"."assessments"
  ADD CONSTRAINT "screening_assessment_shape" CHECK (((source <> 'screening_review'::text) OR ((evidence IS
    NOT NULL) AND ((char_length(TRIM(BOTH FROM evidence)) >= 20) AND (char_length(TRIM(BOTH FROM evidence)) <= 6000)) AND (recommendation IS
    NOT NULL) AND (recommendation = ANY (ARRAY['ADVANCE'::text, 'HOLD'::text, 'DECLINE'::text])) AND (score IS
    NOT NULL) AND ((score >= (0)::numeric) AND (score <= (100)::numeric)) AND (submitted_at IS
    NOT NULL) AND (NOT (version IS DISTINCT FROM 1)) AND
    (status = ANY (ARRAY['SUBMITTED'::rush.evaluation_status, 'LOCKED'::rush.evaluation_status, 'VOID'::rush.evaluation_status])))));

CREATE INDEX assessments_by_assignment ON rush.assessments USING btree (source, assignment_id, VERSION);

CREATE INDEX assessments_by_reviewer_cycle ON rush.assessments USING btree (reviewer_id, cycle_id, status);

CREATE INDEX assessments_by_round_application ON rush.assessments USING btree (round_id, application_id, status);

CREATE UNIQUE INDEX assessments_interview_version ON rush.assessments USING btree (assignment_id, VERSION)
  WHERE (source = 'evaluation'::text);

CREATE UNIQUE INDEX assessments_one_screening_review_per_assignment ON rush.assessments USING btree (assignment_id)
  WHERE (source = 'screening_review'::text);

CREATE INDEX assessments_screening_ratings ON rush.assessments USING gin (ratings jsonb_path_ops)
  WHERE (source = 'screening_review'::text);

CREATE INDEX assessments_supersedes ON rush.assessments USING btree (source, supersedes_id)
  WHERE (supersedes_id IS NOT NULL);

CREATE TRIGGER clear_interview_draft
  AFTER INSERT OR UPDATE OF status ON rush.assessments
  FOR EACH ROW
  WHEN ((new.source = 'evaluation'::text))
  EXECUTE FUNCTION rush.clear_submitted_evaluation_draft();

CREATE TRIGGER interview_assessment_set_updated_at
  BEFORE UPDATE OF source_id,
    assignment_id, reviewer_id, rubric_id, VERSION, status, evidence, submitted_at, supersedes_id, voided_at, created_at, updated_at, session ON rush.assessments
  FOR EACH ROW
  WHEN ((new.source = 'evaluation'::text))
  EXECUTE FUNCTION rush.set_updated_at();

CREATE TRIGGER require_interview_calibration
  BEFORE INSERT ON rush.assessments
  FOR EACH ROW
  WHEN ((new.source = 'evaluation'::text))
  EXECUTE FUNCTION rush.require_round_calibration_before_evaluation();

CREATE TRIGGER scope_assessment_draft
  BEFORE INSERT OR UPDATE OF source, source_id, assignment_id, rubric_id ON rush.assessments
  FOR EACH ROW
  EXECUTE FUNCTION rush.scope_assessment_draft();

CREATE TRIGGER scope_interview_assessment
  BEFORE INSERT OR UPDATE OF assignment_id ON rush.assessments
  FOR EACH ROW
  WHEN ((new.source = 'evaluation'::text))
  EXECUTE FUNCTION rush.scope_interview_assessment();

CREATE TRIGGER scope_screening_assessment
  BEFORE INSERT OR UPDATE OF assignment_id, submitted_at ON rush.assessments
  FOR EACH ROW
  WHEN ((new.source = 'screening_review'::text))
  EXECUTE FUNCTION rush.scope_screening_assessment();

CREATE TRIGGER screening_assessment_clear_draft
  AFTER INSERT ON rush.assessments
  FOR EACH ROW
  WHEN ((new.source = 'screening_review'::text))
  EXECUTE FUNCTION rush.clear_screening_review_draft();

CREATE TRIGGER sync_interview_rating_keys
  AFTER INSERT OR UPDATE OF ratings ON rush.assessments
  FOR EACH ROW
  WHEN ((new.source = 'evaluation'::text))
  EXECUTE FUNCTION rush.sync_interview_rating_keys();

CREATE TRIGGER validate_screening_assessment_ratings
  BEFORE INSERT OR UPDATE OF ratings ON rush.assessments
  FOR EACH ROW
  WHEN ((new.source = 'screening_review'::text))
  EXECUTE FUNCTION rush.validate_screening_assessment_ratings();

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."assessments" TO "postgres";

REVOKE ALL ON TABLE "rush"."assessments" FROM "service_role";

GRANT SELECT ON TABLE "rush"."assessments" TO "service_role";

REVOKE ALL ON TABLE rush.assessments FROM authenticated;
