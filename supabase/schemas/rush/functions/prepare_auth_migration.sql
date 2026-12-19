CREATE OR REPLACE FUNCTION rush.prepare_auth_migration (
  source_user_id uuid,
  expected_email text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  normalized_email text := lower(trim(expected_email));
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if normalized_email = '' then
    raise exception 'expected email required' using errcode = '22023';
  end if;
  if not exists (
    select 1 from rush.profiles p
    where p.id = source_user_id and p.primary_email = normalized_email
  ) then
    raise exception 'source identity does not match profile' using errcode = '22023';
  end if;

  insert into rush.auth_migration_ledger (source_user_id, expected_email, status)
  values (source_user_id, normalized_email, 'PREPARED')
  on conflict on constraint auth_migration_ledger_pkey do update
  set expected_email = excluded.expected_email,
      status = case when rush.auth_migration_ledger.status = 'LINKED' then 'LINKED' else 'PREPARED' end,
      updated_at = now();
  return true;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."prepare_auth_migration"(uuid, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."prepare_auth_migration"(uuid, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.prepare_auth_migration(uuid, text) FROM authenticated;
