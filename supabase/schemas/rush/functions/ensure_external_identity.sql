CREATE OR REPLACE FUNCTION rush.ensure_external_identity (
  identity_issuer       text,
  identity_subject      text,
  identity_email        text,
  identity_display_name text,
  existing_app_user_id  uuid DEFAULT NULL::uuid
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  canonical_issuer text := trim(trailing '/' from trim(identity_issuer));
  canonical_subject text := trim(identity_subject);
  normalized_email text := lower(trim(identity_email));
  safe_name text := left(coalesce(nullif(trim(identity_display_name), ''), split_part(normalized_email, '@', 1), 'MECG user'), 120);
  resolved_id uuid;
  ledger_email text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if canonical_issuer = '' or canonical_subject = '' or normalized_email = '' then
    raise exception 'issuer, subject, and email are required' using errcode = '22023';
  end if;

  select i.app_user_id into resolved_id
  from rush.auth_identities i
  where i.issuer = canonical_issuer and i.subject = canonical_subject;

  if resolved_id is not null then
    update rush.auth_identities
    set disabled_at = null, updated_at = now()
    where issuer = canonical_issuer and subject = canonical_subject;
    update rush.profiles
    set display_name = safe_name, primary_email = normalized_email, active = true, updated_at = now()
    where id = resolved_id;
    return resolved_id;
  end if;

  if existing_app_user_id is not null then
    select l.expected_email into ledger_email
    from rush.auth_migration_ledger l
    where l.source_user_id = existing_app_user_id
      and l.status in ('PREPARED', 'LINKED')
    for update;
    if ledger_email is null or ledger_email <> normalized_email then
      raise exception 'migration identity is not prepared' using errcode = '22023';
    end if;
    resolved_id := existing_app_user_id;
  else
    resolved_id := gen_random_uuid();
  end if;

  begin
    insert into rush.profiles (id, display_name, primary_email)
    values (resolved_id, safe_name, normalized_email)
    on conflict (id) do update
    set display_name = excluded.display_name,
        primary_email = excluded.primary_email,
        active = true,
        updated_at = now();

    insert into rush.auth_identities (issuer, subject, app_user_id)
    values (canonical_issuer, canonical_subject, resolved_id);
  exception when unique_violation then
    select i.app_user_id into resolved_id
    from rush.auth_identities i
    where i.issuer = canonical_issuer and i.subject = canonical_subject;
    if resolved_id is null then
      raise;
    end if;
  end;

  if existing_app_user_id is not null then
    update rush.auth_migration_ledger
    set provider_subject = canonical_subject, status = 'LINKED', linked_at = coalesce(linked_at, now()), updated_at = now()
    where source_user_id = existing_app_user_id;
  end if;
  perform rush.claim_membership_allowlist(resolved_id, normalized_email);
  return resolved_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."ensure_external_identity"(text, text, text, text, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."ensure_external_identity"(text, text, text, text, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.ensure_external_identity(text, text, text, text, uuid) FROM authenticated;
