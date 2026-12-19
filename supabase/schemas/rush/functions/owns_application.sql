CREATE OR REPLACE FUNCTION rush.owns_application (
  target_application_id text
)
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
    where a.id = target_application_id
      and p.auth_user_id = rush.actor_id()
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."owns_application"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."owns_application"(text) FROM PUBLIC;
