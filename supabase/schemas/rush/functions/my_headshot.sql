CREATE OR REPLACE FUNCTION rush.my_headshot()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1
    from rush.applications a
    join rush.pnms p on p.id = a.pnm_id
    join rush.rush_cycles c on c.id = a.cycle_id
    where p.auth_user_id = rush.actor_id()
      and a.headshot_storage_path is not null
      and c.status = 'OPEN'
      and (c.opens_at is null or c.opens_at <= now())
      and (c.closes_at is null or c.closes_at >= now())
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_headshot"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_headshot"() FROM PUBLIC;
