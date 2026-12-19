CREATE OR REPLACE FUNCTION rush.my_capabilities (
  p_cycle text
)
  RETURNS text[]
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select coalesce(array_agg(distinct k.capability order by k.capability), '{}'::text[])
  from rush.memberships m
  join rush.profiles p on p.id = m.user_id
  join rush.rush_cycles c on c.id = m.cycle_id
  join rush.authz_capability k on k.role = m.role
  where m.user_id = rush.actor_id()
    and m.cycle_id = p_cycle
    and m.active
    and p.active
    and not (k.blocked_when_cycle_closed and c.status in ('CLOSED', 'ARCHIVED'));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_capabilities"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_capabilities"(text) FROM PUBLIC;
