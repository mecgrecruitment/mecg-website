CREATE OR REPLACE FUNCTION rush.workflow_test_claims (
  target_user_id uuid,
  target_role    text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  identity_row rush.auth_identities%rowtype;
begin
  if target_role not in ('authenticated', 'service_role') then
    raise exception 'invalid workflow test role' using errcode = '22023';
  end if;

  select * into identity_row
  from rush.auth_identities i
  where i.app_user_id = target_user_id and i.disabled_at is null
  -- Prefer a real external identity when one exists. Legacy-only pgTAP
  -- profiles still fall back to their UUID-subject identity.
  order by (i.subject = target_user_id::text), i.created_at desc
  limit 1;

  if identity_row.subject is null then
    raise exception 'workflow test identity missing' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'iss', identity_row.issuer,
    'sub', identity_row.subject,
    'role', target_role
  )::text;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."workflow_test_claims"(uuid, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."workflow_test_claims"(uuid, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.workflow_test_claims(uuid, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.workflow_test_claims(uuid, text) FROM service_role;
