-- Retire the live workspace while preserving lab records and existing grants for
-- the permission-gated Cycle Records export. The archive reads those tables directly.
create or replace function rush.member_tool_access(c text, k text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(k in ('pipeline','evidence'),false) and (
 rush.has_cycle_role(c,array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
 or (rush.has_cycle_role(c,array['RECRUITMENT_COMMITTEE']::rush.member_role[])
 and exists(select 1 from rush.rush_cycles rc where rc.id=c and rc.status not in ('CLOSED','ARCHIVED'))));
$$;

create or replace function rush.set_member_tool_reviewer(c text,k text,target_user uuid,enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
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
end; $$;
