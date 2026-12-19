CREATE OR REPLACE FUNCTION rush.can_start_application()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  with open_cycle as (
    select c.id
    from rush.rush_cycles c
    where c.status = 'OPEN'
      and (c.opens_at is null or c.opens_at <= now())
      and (c.closes_at is null or c.closes_at >= now())
    order by c.created_at desc
    limit 1
  )
  select exists (
    select 1
    from open_cycle o
    where rush.application_portal_allows(rush.actor_id())
      and not exists (
        select 1
        from rush.applications a
        join rush.pnms p on p.id = a.pnm_id
        where p.auth_user_id = rush.actor_id() and a.cycle_id = o.id
      )
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."can_start_application"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."can_start_application"() FROM PUBLIC;
