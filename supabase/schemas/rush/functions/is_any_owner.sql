CREATE OR REPLACE FUNCTION rush.is_any_owner()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select exists(select 1 from rush.memberships m join rush.profiles p on p.id=m.user_id
  where m.user_id=rush.actor_id() and m.active and p.active and m.role='OWNER');
$function$;

GRANT EXECUTE ON FUNCTION "rush"."is_any_owner"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."is_any_owner"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.is_any_owner() FROM authenticated;
