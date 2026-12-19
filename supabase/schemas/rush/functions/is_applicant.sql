CREATE OR REPLACE FUNCTION rush.is_applicant()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists(
    select 1 from rush.pnms p
    join rush.applications a on a.pnm_id = p.id
    where p.auth_user_id = rush.actor_id() and a.status not in ('DRAFT', 'NEEDS_INFO')
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."is_applicant"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."is_applicant"() FROM PUBLIC;
