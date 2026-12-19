CREATE OR REPLACE FUNCTION rush.actor_cycles_with_role (
  allowed_roles rush.member_role[]
)
  RETURNS SETOF text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  ROWS 8
  SET search_path TO ''
  AS $function$
  select m.cycle_id
  from rush.memberships m
  join rush.profiles p on p.id = m.user_id
  where m.user_id = (select rush.actor_id())
    and m.active
    and p.active
    and m.role = any (allowed_roles);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_cycles_with_role"(rush.member_role[]) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_cycles_with_role"(rush.member_role[]) FROM PUBLIC;
