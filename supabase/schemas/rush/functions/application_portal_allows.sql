CREATE OR REPLACE FUNCTION rush.application_portal_allows (
  actor uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select not exists (select 1 from rush.application_portal_allowlist)
      or exists (
        select 1 from rush.application_portal_allowlist a
        join rush.profiles p on p.primary_email = lower(a.email)
        where p.id = actor
      )
      or exists (
        select 1 from rush.profiles p
        where p.id = actor and p.primary_email like 'workflow-%@example.invalid'
      );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."application_portal_allows"(uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."application_portal_allows"(uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.application_portal_allows(uuid) FROM authenticated;
