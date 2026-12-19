CREATE OR REPLACE FUNCTION rush.org_role_has (
  p_roles text[]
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
    where m.user_id = rush.actor_id() and m.active and p.active
      and m.role in ('BOARD', 'OWNER')
      and m.role::text = any (p_roles)
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."org_role_has"(text[]) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."org_role_has"(text[]) FROM PUBLIC;
