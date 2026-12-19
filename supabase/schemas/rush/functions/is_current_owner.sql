CREATE OR REPLACE FUNCTION rush.is_current_owner()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1
    from rush.profiles p
    where p.id = rush.actor_id()
      and p.active
      and (
        exists (
          select 1 from rush.org_roles o
          where o.person_id = p.id and o.role = 'OWNER' and o.source = 'GRANT'
            and o.term_start <= current_date
            and (o.term_end is null or o.term_end >= current_date)
        )
        or exists (
          select 1 from rush.memberships m
          join rush.rush_cycles c on c.id = m.cycle_id
          where m.user_id = p.id and m.active and m.role = 'OWNER'
            and c.status not in ('CLOSED', 'ARCHIVED')
        )
      )
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."is_current_owner"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."is_current_owner"() FROM PUBLIC;
