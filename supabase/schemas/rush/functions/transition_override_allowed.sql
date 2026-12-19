CREATE OR REPLACE FUNCTION rush.transition_override_allowed (
  p_cycle text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select rush.authz_has('MANAGE_MEMBERSHIPS', p_cycle);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."transition_override_allowed"(text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."transition_override_allowed"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.transition_override_allowed(text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.transition_override_allowed(text) FROM service_role;
