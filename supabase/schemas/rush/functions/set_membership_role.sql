CREATE OR REPLACE FUNCTION rush.set_membership_role(
  target_user_id uuid,
  target_cycle_id text,
  target_role rush.member_role
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  -- A plain Board role change does not express a Tech Chair preference.
  IF target_role = 'BOARD' THEN
    RETURN rush.apply_membership_role(target_user_id, target_cycle_id, target_role);
  END IF;

  RETURN rush.set_membership_role(target_user_id, target_cycle_id, target_role, false);
END;
$function$;
REVOKE ALL ON FUNCTION rush.set_membership_role(uuid, text, rush.member_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rush.set_membership_role(uuid, text, rush.member_role) TO authenticated, service_role;

create or replace function rush.set_membership_role(
  target_user_id uuid,
  target_cycle_id text,
  target_role rush.member_role,
  as_tech_chair boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  membership_id text;
begin
  if as_tech_chair is null or (as_tech_chair and target_role is distinct from 'BOARD') then
    raise exception 'Tech Chair requires Board access' using errcode = '22023';
  end if;

  -- Reuse the Owner, self-change, active membership and locking checks.
  membership_id := rush.apply_membership_role(target_user_id, target_cycle_id, target_role);

  update rush.memberships
  set is_tech_chair = as_tech_chair
  where user_id = target_user_id
    and cycle_id = target_cycle_id
    and role = 'BOARD'
    and is_tech_chair <> as_tech_chair;

  if found then
    insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
    values (
      rush.actor_id(), target_cycle_id, 'TECH_CHAIR_CHANGED', 'Profile', target_user_id::text,
      jsonb_build_object('assigned', as_tech_chair)
    );
  end if;

  return membership_id;
end;
$$;
revoke all on function rush.set_membership_role(uuid, text, rush.member_role, boolean) from public, anon;
grant execute on function rush.set_membership_role(uuid, text, rush.member_role, boolean) to authenticated, service_role;
