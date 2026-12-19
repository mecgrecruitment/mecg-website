CREATE OR REPLACE FUNCTION rush.actor_application_cycle_ids()
  RETURNS SETOF text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  ROWS 4
  SET search_path TO ''
  AS $function$
  select a.cycle_id
  from rush.applications a
  join rush.pnms p on p.id = a.pnm_id
  where p.auth_user_id = (select rush.actor_id());
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_application_cycle_ids"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_application_cycle_ids"() FROM PUBLIC;
