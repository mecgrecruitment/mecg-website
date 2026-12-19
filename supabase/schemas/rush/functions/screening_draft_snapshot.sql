CREATE OR REPLACE FUNCTION rush.screening_draft_snapshot (
  target_assignment_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object('assignmentId',target_assignment_id,'revision',d.revision,
    'draft',case when d.rubric_id=b.rubric_id and a.status='ASSIGNED' then
      jsonb_build_object('ratings',d.ratings,'evidence',d.evidence,'recommendation',d.recommendation,'updatedAt',d.updated_at) else null end)
  from rush.screening_assignments a join rush.screening_packets p on p.id=a.packet_id
  join rush.screening_batches b on b.id=p.batch_id
  left join rush.screening_review_drafts d on d.assignment_id=a.id and d.reviewer_id=rush.actor_id()
  where a.id=target_assignment_id and a.reviewer_id=rush.actor_id();
$function$;

GRANT EXECUTE ON FUNCTION "rush"."screening_draft_snapshot"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."screening_draft_snapshot"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.screening_draft_snapshot(text) FROM authenticated;
