CREATE OR REPLACE FUNCTION rush.authz_has (
  p_capability text,
  p_cycle      text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1
    from rush.memberships m
    join rush.profiles p on p.id = m.user_id
    join rush.rush_cycles c on c.id = m.cycle_id
    join rush.authz_capability k on k.role = m.role and k.capability = p_capability
    where m.user_id = rush.actor_id()
      and m.cycle_id = p_cycle
      and m.active
      and p.active
      and not (k.blocked_when_cycle_closed and c.status in ('CLOSED', 'ARCHIVED'))
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."authz_has"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."authz_has"(text, text) FROM PUBLIC;
