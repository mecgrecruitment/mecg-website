CREATE OR REPLACE FUNCTION rush.restore_cycle_membership (
  target_user_id  uuid,
  target_cycle_id text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare restored_roles text[]; role_snapshot jsonb;
begin
  if rush.actor_id() = target_user_id then raise exception 'self restoration forbidden' using errcode = '42501'; end if;
  if not rush.has_cycle_role(target_cycle_id, array['OWNER']::rush.member_role[]) then raise exception 'owner required' using errcode = '42501'; end if;
  if not exists(select 1 from rush.profiles where id = target_user_id and active) then raise exception 'user missing' using errcode = 'P0002'; end if;
  perform id from rush.memberships where cycle_id = target_cycle_id order by id for update;
  select metadata->'roles' into role_snapshot
  from rush.audit_events where cycle_id = target_cycle_id and action = 'MEMBERSHIP_DEACTIVATED'
    and resource_id = target_user_id::text order by created_at desc limit 1;
  if role_snapshot is null then return false; end if;
  select array_agg(value) into restored_roles from jsonb_array_elements_text(role_snapshot);
  if exists(select 1 from rush.screening_reviewers sr join rush.screening_batches b on b.id = sr.batch_id
    where sr.reviewer_id = target_user_id and b.cycle_id = target_cycle_id)
    and restored_roles && array['RECRUITMENT_COMMITTEE','BOARD','PANEL','OWNER']::text[]
  then raise exception 'screening reviewer cannot receive a privileged role in the same cycle' using errcode = '42501'; end if;
  update rush.memberships set active = true, revoked_at = null
    where cycle_id = target_cycle_id and user_id = target_user_id and not active and role::text = any(restored_roles);
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
  values(rush.actor_id(), target_cycle_id, 'MEMBERSHIP_RESTORED', 'Profile', target_user_id::text,
    jsonb_build_object('roles', restored_roles));
  return true;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."restore_cycle_membership"(uuid, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."restore_cycle_membership"(uuid, text) FROM PUBLIC;
