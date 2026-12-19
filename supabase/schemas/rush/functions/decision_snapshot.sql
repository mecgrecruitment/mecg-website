CREATE OR REPLACE FUNCTION rush.decision_snapshot (
  p_decision_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object(
    'decisionId', d.id, 'applicationId', d.application_id, 'cycleId', d.cycle_id,
    'outcome', d.outcome, 'status', d.status,
    'approvals', rush.decision_valid_approvals(d.id),
    'proposedByMe', d.created_by_id = rush.actor_id(),
    'approvedByMe', exists (select 1 from rush.decision_approvals a where a.decision_id = d.id and a.approver_id = rush.actor_id()))
  from rush.decisions d where d.id = p_decision_id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_snapshot"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_snapshot"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_snapshot(text) FROM authenticated;
