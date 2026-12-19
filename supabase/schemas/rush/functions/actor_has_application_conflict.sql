CREATE OR REPLACE FUNCTION rush.actor_has_application_conflict (
  target_application_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1 from rush.conflict_declarations c
    where c.application_id = target_application_id and c.declarer_id = rush.actor_id()
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_has_application_conflict"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_has_application_conflict"(text) FROM PUBLIC;
