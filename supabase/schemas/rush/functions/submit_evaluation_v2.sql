CREATE OR REPLACE FUNCTION rush.submit_evaluation_v2 (
  target_assignment_id    text,
  submitted_ratings       jsonb,
  submitted_evidence      text,
  expected_draft_revision uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare current_revision uuid; submitted record;
begin
  perform rush.assert_evaluation_draft_access(target_assignment_id,true);
  select revision into current_revision from rush.evaluation_drafts
  where assignment_id=target_assignment_id and evaluator_id=rush.actor_id();
  if current_revision is distinct from expected_draft_revision then
    return jsonb_build_object('kind','conflict','snapshot',rush.evaluation_draft_snapshot(target_assignment_id));
  end if;
  select * into submitted from rush.submit_evaluation(target_assignment_id,submitted_ratings,submitted_evidence);
  return jsonb_build_object('kind','submitted','assignmentId',target_assignment_id,'evaluationId',submitted.evaluation_id,'score',submitted.score);
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_evaluation_v2"(text, jsonb, text, uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_evaluation_v2"(text, jsonb, text, uuid) FROM PUBLIC;
