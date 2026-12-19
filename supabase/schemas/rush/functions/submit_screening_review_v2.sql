CREATE OR REPLACE FUNCTION rush.submit_screening_review_v2 (
  target_assignment_id    text,
  ratings                 jsonb,
  review_evidence         text,
  review_recommendation   text,
  expected_draft_revision uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare current_revision uuid; weighted numeric; review_id text;
begin
  perform rush.assert_screening_draft_access(target_assignment_id,true);
  perform rush.assert_screening_draft_writable(target_assignment_id);
  select revision into current_revision from rush.screening_review_drafts where assignment_id=target_assignment_id;
  if current_revision is distinct from expected_draft_revision then
    return jsonb_build_object('kind','conflict','snapshot',rush.screening_draft_snapshot(target_assignment_id));
  end if;
  weighted:=rush.submit_screening_review(target_assignment_id,ratings,review_evidence,review_recommendation);
  select id into strict review_id from rush.screening_reviews where assignment_id=target_assignment_id and reviewer_id=rush.actor_id();
  return jsonb_build_object('kind','submitted','assignmentId',target_assignment_id,'reviewId',review_id,'score',weighted);
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_screening_review_v2"(text, jsonb, text, text, uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_screening_review_v2"(text, jsonb, text, text, uuid) FROM PUBLIC;
