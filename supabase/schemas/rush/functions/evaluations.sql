CREATE OR REPLACE FUNCTION rush.evaluations (
  rush .evaluation_assignments
)
  RETURNS SETOF rush.evaluations
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select e.* from rush.evaluations e where e.assignment_id = $1.id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."evaluations"(rush.evaluation_assignments) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."evaluations"(rush.evaluation_assignments) FROM PUBLIC;
