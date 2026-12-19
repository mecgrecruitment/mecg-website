CREATE OR REPLACE FUNCTION rush.disable_external_identity (
  identity_issuer  text,
  identity_subject text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  update rush.auth_identities
  set disabled_at = coalesce(disabled_at, now()), updated_at = now()
  where issuer = trim(trailing '/' from trim(identity_issuer)) and subject = trim(identity_subject);
  return found;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."disable_external_identity"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."disable_external_identity"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.disable_external_identity(text, text) FROM authenticated;
