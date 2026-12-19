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
