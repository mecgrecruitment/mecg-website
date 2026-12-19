CREATE OR REPLACE FUNCTION rush.criterion_ratings (
  rush .evaluations
)
  RETURNS SETOF rush.criterion_ratings
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select r.* from rush.criterion_ratings r where r.evaluation_id = $1.id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."criterion_ratings"(rush.evaluations) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."criterion_ratings"(rush.evaluations) FROM PUBLIC;
