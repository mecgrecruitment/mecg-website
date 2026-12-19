CREATE OR REPLACE FUNCTION rush.handle_new_auth_user()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  profile_name text;
  normalized_email text := nullif(lower(trim(new.email)), '');
begin
  profile_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'MECG user'
  );
  insert into rush.profiles (id, display_name, primary_email)
  values (new.id, left(profile_name, 120), normalized_email)
  on conflict (id) do update
  set display_name = excluded.display_name, primary_email = excluded.primary_email, active = true, updated_at = now();

  insert into rush.auth_identities (issuer, subject, app_user_id)
  values
    ('https://chrxtsohxazngabdcpzb.supabase.co/auth/v1', new.id::text, new.id),
    ('http://127.0.0.1:54321/auth/v1', new.id::text, new.id)
  on conflict (issuer, subject) do update set app_user_id = excluded.app_user_id, disabled_at = null, updated_at = now();
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."handle_new_auth_user"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."handle_new_auth_user"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.handle_new_auth_user() FROM authenticated;
