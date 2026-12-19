CREATE OR REPLACE FUNCTION rush.get_screening_review_draft_v2 (
  target_assignment_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform rush.assert_screening_draft_access(target_assignment_id,false);
  return rush.screening_draft_snapshot(target_assignment_id);
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."get_screening_review_draft_v2"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."get_screening_review_draft_v2"(text) FROM PUBLIC;
