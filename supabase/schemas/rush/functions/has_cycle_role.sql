CREATE OR REPLACE FUNCTION rush.has_cycle_role (
  target_cycle_id text,
  allowed_roles   rush.member_role[]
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
    where m.user_id = rush.actor_id()
      and m.cycle_id = target_cycle_id
      and m.active
      and p.active
      and m.role = any (allowed_roles)
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."has_cycle_role"(text, rush.member_role[]) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."has_cycle_role"(text, rush.member_role[]) FROM PUBLIC;
