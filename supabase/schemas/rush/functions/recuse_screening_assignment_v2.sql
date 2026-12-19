CREATE OR REPLACE FUNCTION rush.recuse_screening_assignment_v2 (
  target_assignment_id text,
  recusal_reason       text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  -- The canonical writer locks the same assignment, requires a replacement,
  -- and atomically records the reason, new assignment, cleanup and audit.
  perform rush.recuse_screening_assignment(target_assignment_id,recusal_reason);
  return jsonb_build_object('kind','recused','assignmentId',target_assignment_id);
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."recuse_screening_assignment_v2"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."recuse_screening_assignment_v2"(text, text) FROM PUBLIC;
