CREATE OR REPLACE FUNCTION rush.hash_passes (
  yes_votes  integer,
  total_cast integer
)
  RETURNS boolean
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select total_cast > 0 and yes_votes * 5 >= total_cast * 3;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."hash_passes"(integer, integer) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."hash_passes"(integer, integer) FROM PUBLIC;
