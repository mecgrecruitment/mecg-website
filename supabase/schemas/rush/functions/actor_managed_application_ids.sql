CREATE OR REPLACE FUNCTION rush.actor_managed_application_ids()
  RETURNS SETOF text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  ROWS 256
  SET search_path TO ''
  AS $function$
  select a.id
  from rush.applications a
  where a.cycle_id in (select rush.actor_cycles_with_role(array['BOARD','OWNER']::rush.member_role[]));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_managed_application_ids"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_managed_application_ids"() FROM PUBLIC;
