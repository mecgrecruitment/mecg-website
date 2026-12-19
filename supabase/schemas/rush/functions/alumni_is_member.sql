CREATE OR REPLACE FUNCTION rush.alumni_is_member()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select exists(select 1 from rush.memberships m join rush.profiles p on p.id=m.user_id
  where m.user_id=rush.actor_id() and m.active and p.active and m.role<>'PANEL');
$function$;

GRANT EXECUTE ON FUNCTION "rush"."alumni_is_member"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."alumni_is_member"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.alumni_is_member() FROM authenticated;
