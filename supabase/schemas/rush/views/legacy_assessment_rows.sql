CREATE VIEW "rush"."legacy_assessment_rows" AS  SELECT 'evaluation'::text AS source,
    e.id AS source_id,
    e.assignment_id,
    r.cycle_id,
    r.id AS round_id,
    a.application_id,
    e.evaluator_id AS reviewer_id,
    e.rubric_id,
    e.status,
    e.version,
    COALESCE(( SELECT jsonb_agg(jsonb_build_object('id', c.id, 'criterionId', c.criterion_id, 'score', c.score, 'note', c.note) ORDER BY c.criterion_id) AS jsonb_agg
           FROM rush.criterion_ratings c
          WHERE (c.evaluation_id = e.id)), '[]'::jsonb) AS ratings,
    e.evidence,
    NULL::text AS recommendation,
    NULL::numeric AS score,
    e.session,
    e.supersedes_id,
    NULL::uuid AS revision,
    NULL::uuid AS mutation_id,
    NULL::jsonb AS mutation_payload,
    NULL::jsonb AS confirmed_result,
    e.created_at,
    e.updated_at,
    e.submitted_at,
    e.voided_at
   FROM ((rush.evaluations e
     JOIN rush.evaluation_assignments a ON ((a.id = e.assignment_id)))
     JOIN rush.rounds r ON ((r.id = a.round_id)))
UNION ALL
 SELECT 'evaluation_draft'::text AS source,
    d.assignment_id AS source_id,
    d.assignment_id,
    r.cycle_id,
    r.id AS round_id,
    a.application_id,
    d.evaluator_id AS reviewer_id,
    d.rubric_id,
    'DRAFT'::rush.evaluation_status AS status,
    NULL::integer AS version,
    d.ratings,
    d.evidence,
    NULL::text AS recommendation,
    NULL::numeric AS score,
    NULL::integer AS session,
    NULL::text AS supersedes_id,
    d.revision,
    d.mutation_id,
    d.mutation_payload,
    d.confirmed_result,
    d.created_at,
    d.updated_at,
    NULL::timestamp with time zone AS submitted_at,
    NULL::timestamp with time zone AS voided_at
   FROM ((rush.evaluation_drafts d
     JOIN rush.evaluation_assignments a ON ((a.id = d.assignment_id)))
     JOIN rush.rounds r ON ((r.id = a.round_id)))
UNION ALL
 SELECT 'screening_review'::text AS source,
    s.id AS source_id,
    s.assignment_id,
    b.cycle_id,
    rubric.round_id,
    p.application_id,
    s.reviewer_id,
    b.rubric_id,
    (
        CASE a.status
            WHEN 'LOCKED'::text THEN 'LOCKED'::text
            WHEN 'RECUSED'::text THEN 'VOID'::text
            ELSE 'SUBMITTED'::text
        END)::rush.evaluation_status AS status,
    1 AS version,
    COALESCE(( SELECT jsonb_agg(jsonb_build_object('criterionId', c.criterion_id, 'score', c.score, 'note', c.note) ORDER BY c.criterion_id) AS jsonb_agg
           FROM rush.screening_ratings c
          WHERE (c.review_id = s.id)), '[]'::jsonb) AS ratings,
    s.evidence,
    s.recommendation,
    s.score,
    NULL::integer AS session,
    NULL::text AS supersedes_id,
    NULL::uuid AS revision,
    NULL::uuid AS mutation_id,
    NULL::jsonb AS mutation_payload,
    NULL::jsonb AS confirmed_result,
    s.submitted_at AS created_at,
    GREATEST(s.submitted_at, a.updated_at) AS updated_at,
    s.submitted_at,
        CASE
            WHEN (a.status = 'RECUSED'::text) THEN a.updated_at
            ELSE NULL::timestamp with time zone
        END AS voided_at
   FROM ((((rush.screening_reviews s
     JOIN rush.screening_assignments a ON ((a.id = s.assignment_id)))
     JOIN rush.screening_packets p ON ((p.id = a.packet_id)))
     JOIN rush.screening_batches b ON ((b.id = p.batch_id)))
     JOIN rush.rubrics rubric ON ((rubric.id = b.rubric_id)))
UNION ALL
 SELECT 'screening_draft'::text AS source,
    d.assignment_id AS source_id,
    d.assignment_id,
    b.cycle_id,
    rubric.round_id,
    p.application_id,
    d.reviewer_id,
    d.rubric_id,
    'DRAFT'::rush.evaluation_status AS status,
    NULL::integer AS version,
    d.ratings,
    d.evidence,
    d.recommendation,
    NULL::numeric AS score,
    NULL::integer AS session,
    NULL::text AS supersedes_id,
    d.revision,
    d.mutation_id,
    d.mutation_payload,
    d.confirmed_result,
    d.created_at,
    d.updated_at,
    NULL::timestamp with time zone AS submitted_at,
    NULL::timestamp with time zone AS voided_at
   FROM ((((rush.screening_review_drafts d
     JOIN rush.screening_assignments a ON ((a.id = d.assignment_id)))
     JOIN rush.screening_packets p ON ((p.id = a.packet_id)))
     JOIN rush.screening_batches b ON ((b.id = p.batch_id)))
     JOIN rush.rubrics rubric ON ((rubric.id = d.rubric_id)));

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."legacy_assessment_rows" TO "postgres";

REVOKE ALL ON TABLE "rush"."legacy_assessment_rows" FROM "service_role";

GRANT SELECT ON TABLE "rush"."legacy_assessment_rows" TO "service_role";

REVOKE ALL ON TABLE rush.legacy_assessment_rows FROM authenticated;
