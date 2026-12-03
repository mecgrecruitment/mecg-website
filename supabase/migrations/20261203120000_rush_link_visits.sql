-- Rush link tracking: each flyer, post or announcement gets its own ?from= tag.
-- Visits are counted per tag per Detroit day; no IP, cookie or user id is stored.
-- Interest sign-ups carry the tag in their existing how_heard field (see /api/interest).

create table if not exists rush.link_visits (
  source text not null check (source ~ '^[a-z0-9][a-z0-9-]{0,47}$'),
  day date not null,
  visits integer not null default 0 check (visits >= 0),
  primary key (source, day)
);

alter table rush.link_visits enable row level security;
alter table rush.link_visits force row level security;

-- Board and owners of any cycle read the counts; nobody writes except record_link_visit.
create policy link_visits_board_read on rush.link_visits
for select to authenticated
using (exists (select 1 from rush.actor_cycles_with_role(array['BOARD'::rush.member_role, 'OWNER'::rush.member_role])));

revoke all on rush.link_visits from public, anon, authenticated;
grant select on rush.link_visits to authenticated;
grant all on rush.link_visits to service_role;

create or replace function rush.record_link_visit(link_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_source text := lower(trim(link_source));
begin
  if v_source is null or v_source !~ '^[a-z0-9][a-z0-9-]{0,47}$' then
    raise exception 'invalid link source' using errcode = '22023';
  end if;
  insert into rush.link_visits (source, day, visits)
  values (v_source, (now() at time zone 'America/Detroit')::date, 1)
  on conflict (source, day) do update set visits = rush.link_visits.visits + 1;
end;
$$;

-- Called only by /api/links/visit through the service-role client, after its own rate limit.
revoke all on function rush.record_link_visit(text) from public;
grant execute on function rush.record_link_visit(text) to service_role;

-- Same function as 20260910210000_upload_rate_limit_buckets.sql plus the link-visit bucket:
-- 120 per IP per hour, because a dorm or lecture hall shares one campus address.
create or replace function rush.check_rate_limit(p_bucket text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
  v_max int;
  v_window_seconds int;
  v_prefix text := split_part(p_bucket, ':', 1);
begin
  v_max := case v_prefix
    when 'login' then 10
    when 'login-email' then 10
    when 'signup' then 5
    when 'forgot-password' then 5
    when 'forgot-password-email' then 5
    when 'apply' then 10
    when 'apply-ip' then 500
    when 'apply-draft' then 1200
    when 'apply-draft-ip' then 60000
    when 'resume-upload' then 15
    when 'resume-finalize' then 30
    when 'headshot-upload' then 15
    when 'interest' then 10
    when 'link-visit' then 120
    else 5
  end;
  v_window_seconds := case v_prefix
    when 'login' then 900
    when 'login-email' then 900
    when 'signup' then 3600
    when 'forgot-password' then 3600
    when 'forgot-password-email' then 3600
    when 'apply' then 3600
    when 'apply-ip' then 3600
    when 'apply-draft' then 3600
    when 'apply-draft-ip' then 3600
    when 'resume-upload' then 900
    when 'resume-finalize' then 900
    when 'headshot-upload' then 900
    when 'interest' then 3600
    when 'link-visit' then 3600
    else 300
  end;

  insert into rush.rate_limits (bucket, count, window_start)
  values (p_bucket, 1, now())
  on conflict (bucket) do update
    set count = case when rush.rate_limits.window_start < now() - (v_window_seconds || ' seconds')::interval
                 then 1 else rush.rate_limits.count + 1 end,
        window_start = case when rush.rate_limits.window_start < now() - (v_window_seconds || ' seconds')::interval
                        then now() else rush.rate_limits.window_start end
  returning count into v_count;
  return v_count <= v_max;
end;
$$;
revoke all on function rush.check_rate_limit(text) from public;
grant execute on function rush.check_rate_limit(text) to service_role;
