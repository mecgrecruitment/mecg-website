CREATE OR REPLACE FUNCTION rush.set_member_tool_reviewer (
  c           text,
  k           text,
  target_user uuid,
  enabled     boolean
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if not rush.has_cycle_role(c,array['OWNER']::rush.member_role[]) then raise exception 'Owner access required' using errcode='42501'; end if;
 if k not in ('pipeline','evidence','lab') or k is null or enabled is null then raise exception 'Invalid tool access' using errcode='22023'; end if;
 if k='lab' and enabled then raise exception 'AI Lab is retired' using errcode='22023'; end if;
 if enabled then
  if not exists(select 1 from rush.memberships m join rush.profiles p on p.id=m.user_id where m.cycle_id=c and m.user_id=target_user and m.active and p.active) then raise exception 'Active membership required' using errcode='22023'; end if;
  insert into rush.member_tool_reviewers values(c,k,target_user) on conflict do nothing;
 else delete from rush.member_tool_reviewers where cycle_id=c and kind=k and user_id=target_user; end if;
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(rush.actor_id(),c,'MEMBER_TOOL_ACCESS_CHANGED','MemberToolAccess',target_user::text,jsonb_build_object('kind',k,'enabled',enabled));
 return true;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."set_member_tool_reviewer"(text, text, uuid, boolean) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_member_tool_reviewer"(text, text, uuid, boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.set_member_tool_reviewer(text, text, uuid, boolean) FROM authenticated;
