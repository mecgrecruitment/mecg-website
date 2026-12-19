CREATE OR REPLACE FUNCTION rush.is_active_screening_reviewer (
  target_cycle_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select rush.is_eligible_screening_reviewer(target_cycle_id,rush.actor_id()) and exists(
    select 1 from rush.screening_reviewers sr join rush.screening_batches b on b.id=sr.batch_id
    where b.cycle_id=target_cycle_id and b.status='PUBLISHED' and sr.reviewer_id=rush.actor_id() and sr.active
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."is_active_screening_reviewer"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."is_active_screening_reviewer"(text) FROM PUBLIC;
