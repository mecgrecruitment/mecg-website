CREATE OR REPLACE FUNCTION rush.actor_id()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select i.app_user_id
  from rush.auth_identities i
  where i.issuer = trim(trailing '/' from coalesce(auth.jwt() ->> 'iss', ''))
    and i.subject = coalesce(auth.jwt() ->> 'sub', '')
    and i.disabled_at is null;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_id"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_id"() FROM PUBLIC;
