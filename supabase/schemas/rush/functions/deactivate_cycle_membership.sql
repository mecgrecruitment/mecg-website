CREATE OR REPLACE FUNCTION rush.deactivate_cycle_membership (
  target_user_id    uuid,
  target_cycle_id   text,
  revocation_reason text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare previous_roles text[];
begin
  if rush.actor_id() = target_user_id then raise exception 'self deactivation forbidden' using errcode = '42501'; end if;
  if not rush.has_cycle_role(target_cycle_id, array['OWNER']::rush.member_role[]) then raise exception 'owner required' using errcode = '42501'; end if;
  if char_length(trim(revocation_reason)) not between 1 and 1000 then raise exception 'reason required' using errcode = '22023'; end if;
  perform id from rush.memberships where cycle_id = target_cycle_id order by id for update;
  select array_agg(role::text order by role::text) into previous_roles from rush.memberships
    where cycle_id = target_cycle_id and user_id = target_user_id and active;
  if previous_roles is null then return false; end if;
  if 'OWNER' = any(previous_roles) and not exists(select 1 from rush.memberships
    where cycle_id = target_cycle_id and role = 'OWNER' and active and user_id <> target_user_id)
  then raise exception 'cycle must retain an owner' using errcode = '55000'; end if;
  update rush.memberships set active = false, revoked_at = now()
    where cycle_id = target_cycle_id and user_id = target_user_id and active;
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
  values(rush.actor_id(), target_cycle_id, 'MEMBERSHIP_DEACTIVATED', 'Profile', target_user_id::text,
    jsonb_build_object('roles', previous_roles, 'reason', trim(revocation_reason)));
  return true;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."deactivate_cycle_membership"(uuid, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."deactivate_cycle_membership"(uuid, text, text) FROM PUBLIC;
