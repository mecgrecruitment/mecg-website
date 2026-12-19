CREATE OR REPLACE FUNCTION rush.actor_manages_application_cycle (
  target_application_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1 from rush.applications a
    where a.id = target_application_id
      and rush.has_cycle_role(a.cycle_id, array['BOARD','OWNER']::rush.member_role[])
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_manages_application_cycle"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_manages_application_cycle"(text) FROM PUBLIC;
