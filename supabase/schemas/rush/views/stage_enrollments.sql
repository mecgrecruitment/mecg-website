CREATE VIEW "rush"."stage_enrollments" AS  SELECT 'round_participation'::text AS source,
    participation.id AS source_id,
    round.cycle_id,
    participation.round_id,
    participation.application_id,
    participation.rubric_id,
    participation.required_evaluators,
    participation.advanced_at AS enrolled_at,
    NULL::text AS screening_batch_id,
    NULL::text AS screening_batch_status,
    NULL::text AS candidate_code
   FROM ((rush.round_participations participation
     JOIN rush.rounds round ON ((round.id = participation.round_id)))
     JOIN rush.applications application ON (((application.id = participation.application_id) AND (application.cycle_id = round.cycle_id))))
UNION ALL
 SELECT 'screening_packet'::text AS source,
    packet.id AS source_id,
    batch.cycle_id,
    rubric.round_id,
    packet.application_id,
    batch.rubric_id,
    batch.reviews_per_application AS required_evaluators,
    packet.created_at AS enrolled_at,
    batch.id AS screening_batch_id,
    batch.status AS screening_batch_status,
    packet.candidate_code
   FROM ((((rush.screening_packets packet
     JOIN rush.screening_batches batch ON ((batch.id = packet.batch_id)))
     JOIN rush.rubrics rubric ON ((rubric.id = batch.rubric_id)))
     JOIN rush.rounds round ON (((round.id = rubric.round_id) AND (round.cycle_id = batch.cycle_id))))
     JOIN rush.applications application ON (((application.id = packet.application_id) AND (application.cycle_id = batch.cycle_id))));

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."stage_enrollments" TO "postgres";

REVOKE ALL ON TABLE "rush"."stage_enrollments" FROM "service_role";

GRANT SELECT ON TABLE "rush"."stage_enrollments" TO "service_role";

REVOKE ALL ON TABLE rush.stage_enrollments FROM authenticated;
