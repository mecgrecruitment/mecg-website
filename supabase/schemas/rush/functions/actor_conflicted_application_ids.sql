CREATE OR REPLACE FUNCTION rush.actor_conflicted_application_ids()
  RETURNS SETOF text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  ROWS 8
  SET search_path TO ''
  AS $function$
  select c.application_id
  from rush.conflict_declarations c
  where c.declarer_id = (select rush.actor_id());
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_conflicted_application_ids"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_conflicted_application_ids"() FROM PUBLIC;
