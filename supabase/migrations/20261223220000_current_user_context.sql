-- Every signed-in request asked for the actor id, then for that actor's profile
-- and memberships. This answers both in one round trip.
--
-- SECURITY INVOKER on purpose: the profile, membership and cycle rows still pass
-- through the caller's own select policies, so this can never return a row the
-- two separate reads would have hidden. A null result means the identity has no
-- mapping yet, and the application then provisions one.
create or replace function rush.current_user_context()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', actor.id,
    'profile', (
      select jsonb_build_object('name', p.display_name, 'email', p.primary_email, 'active', p.active)
      from rush.profiles p
      where p.id = actor.id
    ),
    'memberships', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id,
        'cycleId', m.cycle_id,
        'role', m.role,
        'active', m.active,
        'cycle', jsonb_build_object(
          'id', c.id,
          'name', c.name,
          'status', c.status,
          'hash_stage', c.hash_stage,
          'createdAt', c.created_at
        )
      )), '[]'::jsonb)
      from rush.memberships m
      join rush.rush_cycles c on c.id = m.cycle_id
      where m.user_id = actor.id and m.active
    )
  )
  from (select rush.actor_id() as id) actor
  where actor.id is not null;
$$;
revoke all on function rush.current_user_context() from public, anon;
grant execute on function rush.current_user_context() to authenticated, service_role;
