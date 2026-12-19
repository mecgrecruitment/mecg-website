CREATE OR REPLACE FUNCTION rush.actor_has_application_in_cycle (
  target_cycle_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1 from rush.applications a
    join rush.pnms p on p.id = a.pnm_id
    where a.cycle_id = target_cycle_id and p.auth_user_id = rush.actor_id()
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_has_application_in_cycle"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_has_application_in_cycle"(text) FROM PUBLIC;
