CREATE OR REPLACE FUNCTION rush.evaluation_draft_snapshot (
  target_assignment_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object('assignmentId',target_assignment_id,
    'revision',(select revision from rush.assessments where source='evaluation_draft' and source_id=target_assignment_id and reviewer_id=rush.actor_id()),
    'draft',rush.get_evaluation_draft(target_assignment_id));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."evaluation_draft_snapshot"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."evaluation_draft_snapshot"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.evaluation_draft_snapshot(text) FROM authenticated;
