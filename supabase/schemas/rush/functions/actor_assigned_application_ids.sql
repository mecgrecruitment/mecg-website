CREATE OR REPLACE FUNCTION rush.actor_assigned_application_ids()
  RETURNS SETOF text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  ROWS 64
  SET search_path TO ''
  AS $function$
  select ea.application_id
  from rush.evaluation_assignments ea
  where ea.evaluator_id = (select rush.actor_id());
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_assigned_application_ids"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_assigned_application_ids"() FROM PUBLIC;
