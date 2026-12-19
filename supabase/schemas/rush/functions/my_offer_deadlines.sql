CREATE OR REPLACE FUNCTION rush.my_offer_deadlines()
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select coalesce((
    select jsonb_object_agg(a.id, a.offer_expires_at)
    from rush.applications a
    join rush.pnms p on p.id = a.pnm_id
    where p.auth_user_id = rush.actor_id() and a.offer_expires_at is not null
  ), '{}'::jsonb);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_offer_deadlines"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_offer_deadlines"() FROM PUBLIC;
