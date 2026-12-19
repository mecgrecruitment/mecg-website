CREATE OR REPLACE FUNCTION rush.officer_handoff_eligible (
  person uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select exists(select 1 from rush.memberships m join rush.profiles p on p.id=m.user_id
  where m.user_id=person and m.active and p.active);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."officer_handoff_eligible"(uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."officer_handoff_eligible"(uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.officer_handoff_eligible(uuid) FROM authenticated;
