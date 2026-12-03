-- Minimal stand-ins for what the coffee chat migration depends on. Synthetic only.
create role anon; create role authenticated; create role service_role;
create schema rush;
grant usage on schema rush to anon, authenticated, service_role;
create type rush.member_role as enum ('MEMBER','BOARD','PANEL','OWNER','RECRUITMENT_COMMITTEE');
create table rush.rush_cycles(id text primary key, status text, created_at timestamptz default now());
create table rush.profiles(id uuid primary key, active boolean default true);
create table rush.memberships(cycle_id text, user_id uuid, role rush.member_role, active boolean default true);
create table rush.audit_events(id bigint generated always as identity primary key, actor_id uuid, cycle_id text, action text, resource text, resource_id text, metadata jsonb default '{}'::jsonb);
create function rush.actor_id() returns uuid language sql stable as $$select nullif(current_setting('test.actor', true), '')::uuid$$;
create function rush.actor_cycles_with_role(allowed_roles rush.member_role[]) returns setof text language sql stable security definer set search_path = '' as $$
  select m.cycle_id from rush.memberships m join rush.profiles p on p.id = m.user_id where m.user_id = (select rush.actor_id()) and m.active and p.active and m.role = any (allowed_roles)$$;
grant execute on function rush.actor_cycles_with_role(rush.member_role[]) to authenticated;
create table rush.rate_hits(bucket text);
create function rush.check_rate_limit(p_bucket text) returns boolean language sql security definer set search_path = '' as $$
  insert into rush.rate_hits values (p_bucket); select (select count(*) from rush.rate_hits where bucket = p_bucket) <= 3$$;
