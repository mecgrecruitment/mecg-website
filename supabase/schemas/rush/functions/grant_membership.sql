CREATE OR REPLACE FUNCTION rush.grant_membership (
  target_user_id  uuid,
  target_cycle_id text,
  target_role     rush.member_role
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare result_id text;
begin
  if rush.actor_id()=target_user_id then raise exception 'self grant forbidden' using errcode='42501'; end if;
  if not rush.has_cycle_role(target_cycle_id,array['OWNER']::rush.member_role[]) then raise exception 'owner required' using errcode='42501'; end if;
  if not exists(select 1 from rush.profiles where id=target_user_id and active) then raise exception 'user missing' using errcode='P0002'; end if;
  if target_role = 'PANEL' and exists(
    select 1 from rush.screening_reviewers sr join rush.screening_batches b on b.id=sr.batch_id
    where sr.reviewer_id=target_user_id and b.cycle_id=target_cycle_id
  ) then raise exception 'screening reviewer cannot receive a privileged role in the same cycle' using errcode='42501'; end if;
  insert into rush.memberships(user_id,cycle_id,role,active,revoked_at) values(target_user_id,target_cycle_id,target_role,true,null)
  on conflict(user_id,cycle_id,role) do update set active=true,revoked_at=null returning id into result_id;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
  values(rush.actor_id(),target_cycle_id,'MEMBERSHIP_GRANTED','Profile',target_user_id::text,jsonb_build_object('role',target_role));
  return result_id;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."grant_membership"(uuid, text, rush.member_role) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."grant_membership"(uuid, text, rush.member_role) FROM PUBLIC;
