CREATE OR REPLACE FUNCTION rush.pnm_for_actor (
  actor uuid
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  person_id text;
  profile_name text;
  profile_email text;
  derived_uniqname text;
begin
  if actor is null then return null; end if;
  select id into person_id from rush.pnms where auth_user_id = actor;
  if person_id is not null then return person_id; end if;

  select nullif(lower(trim(p.primary_email)), ''), nullif(trim(p.display_name), '')
    into profile_email, profile_name
  from rush.profiles p
  where p.id = actor;
  if profile_email is null or char_length(profile_email) not between 3 and 254 then
    raise exception 'profile contact required' using errcode = '42501';
  end if;

  -- Only a real uniqname, so the board can look a walk-up up by it at the table.
  -- Two people cannot share one, and a shared address would have been claimed by
  -- the update below, so this cannot make an assisted lookup ambiguous.
  derived_uniqname := split_part(profile_email, '@', 1);
  if profile_email not like '%@umich.edu' or derived_uniqname !~ '^[a-z][a-z0-9]{1,15}$' then
    derived_uniqname := null;
  end if;

  -- Claim an unlinked record (interest signup, board-entered) rather than
  -- creating a second one: normalized_contact is unique, so the insert below
  -- would fail against it anyway.
  update rush.pnms set auth_user_id = actor, updated_at = now()
  where normalized_contact = profile_email and auth_user_id is null
  returning id into person_id;
  if person_id is not null then return person_id; end if;

  insert into rush.pnms (auth_user_id, name, contact, normalized_contact, uniqname)
  values (
    actor,
    left(coalesce(profile_name, profile_email), 120),
    profile_email,
    profile_email,
    derived_uniqname
  )
  on conflict (normalized_contact) do nothing
  returning id into person_id;
  if person_id is null then
    raise exception 'contact belongs to another account' using errcode = '23505';
  end if;
  return person_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."pnm_for_actor"(uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."pnm_for_actor"(uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.pnm_for_actor(uuid) FROM authenticated;
