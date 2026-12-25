-- Tech Chair is a cycle-scoped Board membership with a distinct designation.
alter table rush.memberships
  add column is_tech_chair boolean not null default false,
  add constraint tech_chair_requires_board check (not is_tech_chair or role = 'BOARD');

alter function rush.set_membership_role(uuid, text, rush.member_role)
  rename to apply_membership_role;
revoke all on function rush.apply_membership_role(uuid, text, rush.member_role)
  from public, anon, authenticated, service_role;

create function rush.set_membership_role(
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

create function rush.set_membership_role(
  target_user_id uuid,
  target_cycle_id text,
  target_role rush.member_role
)
returns text
language sql
security invoker
set search_path = ''
as $$
  select rush.set_membership_role(target_user_id, target_cycle_id, target_role, false);
$$;
revoke all on function rush.set_membership_role(uuid, text, rush.member_role) from public, anon;
grant execute on function rush.set_membership_role(uuid, text, rush.member_role) to authenticated, service_role;

create or replace function rush.cycle_directory(target_cycle_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (
      select 1 from rush.memberships m
      join rush.profiles p on p.id = m.user_id
      where m.cycle_id = target_cycle_id and m.user_id = rush.actor_id() and m.active and p.active
    ) then '[]'::jsonb
    else coalesce((
      select jsonb_agg(entry order by entry->>'name')
      from (
        select jsonb_build_object(
          'id', p.id,
          'name', p.display_name,
          'gradTerm', p.grad_term,
          'major', p.major,
          'position', p.position_title,
          'bio', p.bio,
          'roles', (
            select jsonb_agg(distinct case when m2.is_tech_chair then 'TECH_CHAIR' else m2.role::text end)
            from rush.memberships m2
            where m2.user_id = p.id and m2.cycle_id = target_cycle_id and m2.active
          )
        ) as entry
        from rush.profiles p
        where p.active and exists (
          select 1 from rush.memberships m3
          where m3.user_id = p.id and m3.cycle_id = target_cycle_id and m3.active
        )
      ) rows
    ), '[]'::jsonb)
  end;
$$;
revoke all on function rush.cycle_directory(text) from public, anon;
grant execute on function rush.cycle_directory(text) to authenticated, service_role;
