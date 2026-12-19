CREATE OR REPLACE FUNCTION rush.profiles (
  rush .evaluations
)
  RETURNS SETOF rush.profiles
  LANGUAGE sql
  STABLE
  ROWS 1
  SET search_path TO ''
  AS $function$
  select p.* from rush.profiles p where p.id = $1.evaluator_id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."profiles"(rush.evaluations) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."profiles"(rush.evaluations) FROM PUBLIC;
