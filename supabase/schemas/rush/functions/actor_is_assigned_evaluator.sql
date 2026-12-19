CREATE OR REPLACE FUNCTION rush.actor_is_assigned_evaluator (
  target_application_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1 from rush.evaluation_assignments ea
    where ea.application_id = target_application_id and ea.evaluator_id = rush.actor_id()
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_is_assigned_evaluator"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_is_assigned_evaluator"(text) FROM PUBLIC;
