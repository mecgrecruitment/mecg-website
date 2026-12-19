CREATE OR REPLACE FUNCTION rush.is_decision_ready (
  target_application_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1 from rush.applications a join rush.rounds r on r.cycle_id = a.cycle_id and r.weight > 0
    where a.id = target_application_id and a.status not in ('DRAFT', 'WITHDRAWN')
  ) and not exists (
    select 1 from rush.decision_evidence_rounds(target_application_id) r
    where r.status not in ('FROZEN', 'FINALIZED') or r.valid_locked_evaluations < rush.round_evaluation_requirement(r.round_id, target_application_id)
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."is_decision_ready"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."is_decision_ready"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.is_decision_ready(text) FROM authenticated;
