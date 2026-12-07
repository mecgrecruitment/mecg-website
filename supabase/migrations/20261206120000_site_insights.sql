-- Site insights: first-party analytics for every page of the site.
-- Each row is one thing that happened on a page: a view, the time and scroll depth when the visitor
-- left it, a click, a Core Web Vital, a client error or a named event such as "apply-submit".
-- Visitors are a random id kept in the browser's localStorage. No IP, name, email or account id is
-- stored; location is the country, region and city Vercel derives from the request.

create table if not exists rush.site_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('pageview', 'engage', 'click', 'vital', 'event', 'error')),
  visitor_id uuid not null,
  session_id uuid not null,
  page_id uuid not null,
  path text not null check (char_length(path) between 1 and 300),
  name text check (char_length(name) <= 80),
  label text check (char_length(label) <= 200),
  value double precision,
  referrer_host text check (char_length(referrer_host) <= 120),
  source text check (char_length(source) <= 48),
  utm_source text check (char_length(utm_source) <= 80),
  utm_medium text check (char_length(utm_medium) <= 80),
  utm_campaign text check (char_length(utm_campaign) <= 80),
  device text check (device in ('desktop', 'mobile', 'tablet')),
  browser text check (char_length(browser) <= 40),
  os text check (char_length(os) <= 40),
  country text check (char_length(country) <= 2),
  region text check (char_length(region) <= 64),
  city text check (char_length(city) <= 80),
  screen_w integer check (screen_w between 0 and 20000),
  viewport_w integer check (viewport_w between 0 and 20000),
  language text check (char_length(language) <= 16),
  timezone text check (char_length(timezone) <= 64),
  is_new_visitor boolean,
  engaged_ms integer check (engaged_ms between 0 and 86400000),
  scroll_pct smallint check (scroll_pct between 0 and 100)
);

create index if not exists site_events_at_idx on rush.site_events (at);
create index if not exists site_events_session_idx on rush.site_events (session_id, at);
create index if not exists site_events_kind_at_idx on rush.site_events (kind, at);

alter table rush.site_events enable row level security;
alter table rush.site_events force row level security;

create policy site_events_board_read on rush.site_events
for select to authenticated
using (exists (select 1 from rush.actor_cycles_with_role(array['BOARD'::rush.member_role, 'OWNER'::rush.member_role])));

revoke all on rush.site_events from public, anon, authenticated;
grant select on rush.site_events to authenticated;
grant all on rush.site_events to service_role;

-- Writes a batch the collector has already validated and enriched. Service role only.
create or replace function rush.record_site_events(p_events jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_count integer;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 60 then
    raise exception 'invalid site events' using errcode = '22023';
  end if;
  insert into rush.site_events (
    kind, visitor_id, session_id, page_id, path, name, label, value, referrer_host, source,
    utm_source, utm_medium, utm_campaign, device, browser, os, country, region, city,
    screen_w, viewport_w, language, timezone, is_new_visitor, engaged_ms, scroll_pct
  )
  select
    e.kind, e.visitor_id, e.session_id, e.page_id, e.path, e.name, e.label, e.value, e.referrer_host, e.source,
    e.utm_source, e.utm_medium, e.utm_campaign, e.device, e.browser, e.os, e.country, e.region, e.city,
    e.screen_w, e.viewport_w, e.language, e.timezone, e.is_new_visitor, e.engaged_ms, e.scroll_pct
  from jsonb_to_recordset(p_events) as e(
    kind text, visitor_id uuid, session_id uuid, page_id uuid, path text, name text, label text, value double precision,
    referrer_host text, source text, utm_source text, utm_medium text, utm_campaign text, device text, browser text,
    os text, country text, region text, city text, screen_w integer, viewport_w integer, language text, timezone text,
    is_new_visitor boolean, engaged_ms integer, scroll_pct smallint
  );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function rush.record_site_events(jsonb) from public;
grant execute on function rush.record_site_events(jsonb) to service_role;

-- Every statistic on /admin/insights in one round trip. Security invoker, so the board-only
-- read policy above decides what the caller sees; anyone else gets zeros.
create or replace function rush.site_insights(p_since timestamptz)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
with ev as (
  select *, (at at time zone 'America/Detroit') as local_at
  from rush.site_events
  where at >= p_since
),
views as (select * from ev where kind = 'pageview'),
pages as (
  select v.page_id, v.session_id, v.visitor_id, v.path, v.at,
         coalesce(max(g.engaged_ms), 0) as engaged_ms, max(g.scroll_pct) as scroll_pct
  from views v
  left join ev g on g.kind = 'engage' and g.page_id = v.page_id
  group by v.page_id, v.session_id, v.visitor_id, v.path, v.at
),
ordered as (
  select p.*,
         row_number() over (partition by session_id order by at) as n,
         row_number() over (partition by session_id order by at desc) as n_rev,
         lead(path) over (partition by session_id order by at) as next_path
  from pages p
),
sessions as (
  select session_id, min(visitor_id::text) as visitor_id, count(*) as views, sum(engaged_ms) as engaged_ms,
         min(at) as started, max(at) as last_view
  from pages group by session_id
),
first_views as (
  select distinct on (session_id) * from views order by session_id, at
),
vitals as (select * from ev where kind = 'vital' and value is not null)
select jsonb_build_object(
  'totals', (
    select jsonb_build_object(
      'visitors', (select count(distinct visitor_id) from views),
      'newVisitors', (select count(distinct visitor_id) from views where is_new_visitor),
      'sessions', (select count(*) from sessions),
      'pageviews', (select count(*) from views),
      'bounceRate', (select coalesce(round(100.0 * count(*) filter (where views = 1 and engaged_ms < 10000) / nullif(count(*), 0), 1), 0) from sessions),
      'avgSessionSeconds', (select coalesce(round(avg(engaged_ms) / 1000.0), 0) from sessions),
      'pagesPerSession', (select coalesce(round(avg(views), 2), 0) from sessions),
      'avgScroll', (select coalesce(round(avg(scroll_pct)), 0) from pages where scroll_pct is not null),
      'clicks', (select count(*) from ev where kind = 'click'),
      'errors', (select count(*) from ev where kind = 'error'),
      'rageClicks', (select count(*) from ev where kind = 'event' and name = 'rage-click')
    )
  ),
  'live', (
    select jsonb_build_object(
      'visitors', count(distinct visitor_id),
      'pages', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'visitors', c) order by c desc)
                         from (select path, count(distinct visitor_id) as c from rush.site_events
                               where at >= now() - interval '5 minutes' and kind = 'pageview' group by path limit 10) lp), '[]'::jsonb)
    )
    from rush.site_events where at >= now() - interval '5 minutes'
  ),
  'daily', coalesce((
    select jsonb_agg(jsonb_build_object('day', day, 'visitors', visitors, 'pageviews', pageviews, 'sessions', sessions) order by day)
    from (select local_at::date as day, count(distinct visitor_id) as visitors, count(*) as pageviews, count(distinct session_id) as sessions
          from views group by 1) d
  ), '[]'::jsonb),
  'heatmap', coalesce((
    select jsonb_agg(jsonb_build_object('dow', dow, 'hour', hour, 'pageviews', c))
    from (select extract(isodow from local_at)::int as dow, extract(hour from local_at)::int as hour, count(*) as c
          from views group by 1, 2) h
  ), '[]'::jsonb),
  'pages', coalesce((
    select jsonb_agg(row_to_json(t) order by t.views desc)
    from (
      select path, count(*) as views, count(distinct visitor_id) as visitors,
             round(avg(engaged_ms) / 1000.0) as "avgSeconds",
             round(avg(scroll_pct)) as "avgScroll",
             count(*) filter (where n = 1) as entries,
             count(*) filter (where n_rev = 1) as exits,
             round(100.0 * count(*) filter (where n_rev = 1) / nullif(count(*), 0), 1) as "exitRate"
      from ordered group by path order by count(*) desc limit 40
    ) t
  ), '[]'::jsonb),
  'flows', coalesce((
    select jsonb_agg(row_to_json(t) order by t.count desc)
    from (select path as "from", next_path as "to", count(*) as count from ordered
          where next_path is not null and next_path <> path group by 1, 2 order by 3 desc limit 20) t
  ), '[]'::jsonb),
  'referrers', coalesce((
    select jsonb_agg(row_to_json(t) order by t.visitors desc)
    from (select coalesce(referrer_host, 'Direct') as name, count(distinct visitor_id) as visitors, count(*) as sessions
          from first_views group by 1 order by 2 desc limit 20) t
  ), '[]'::jsonb),
  'campaigns', coalesce((
    select jsonb_agg(row_to_json(t) order by t.visitors desc)
    from (select concat_ws(' / ', nullif(coalesce(source, utm_source), ''), utm_medium, utm_campaign) as name,
                 count(distinct visitor_id) as visitors, count(*) as sessions
          from first_views where coalesce(source, utm_source, utm_medium, utm_campaign) is not null
          group by 1 order by 2 desc limit 20) t
  ), '[]'::jsonb),
  'countries', coalesce((
    select jsonb_agg(row_to_json(t) order by t.visitors desc)
    from (select coalesce(country, '??') as name, count(distinct visitor_id) as visitors from views group by 1 order by 2 desc limit 20) t
  ), '[]'::jsonb),
  'cities', coalesce((
    select jsonb_agg(row_to_json(t) order by t.visitors desc)
    from (select concat_ws(', ', city, region, country) as name, count(distinct visitor_id) as visitors
          from views where city is not null group by 1 order by 2 desc limit 25) t
  ), '[]'::jsonb),
  'devices', coalesce((
    select jsonb_agg(row_to_json(t) order by t.visitors desc)
    from (select coalesce(device, 'unknown') as name, count(distinct visitor_id) as visitors from views group by 1) t
  ), '[]'::jsonb),
  'browsers', coalesce((
    select jsonb_agg(row_to_json(t) order by t.visitors desc)
    from (select coalesce(browser, 'Other') as name, count(distinct visitor_id) as visitors from views group by 1 order by 2 desc limit 12) t
  ), '[]'::jsonb),
  'os', coalesce((
    select jsonb_agg(row_to_json(t) order by t.visitors desc)
    from (select coalesce(os, 'Other') as name, count(distinct visitor_id) as visitors from views group by 1 order by 2 desc limit 12) t
  ), '[]'::jsonb),
  'screens', coalesce((
    select jsonb_agg(row_to_json(t) order by t.visitors desc)
    from (select case when viewport_w is null then 'unknown'
                      when viewport_w < 480 then 'Phone (<480px)'
                      when viewport_w < 768 then 'Large phone (480–767px)'
                      when viewport_w < 1024 then 'Tablet (768–1023px)'
                      when viewport_w < 1440 then 'Laptop (1024–1439px)'
                      else 'Desktop (1440px+)' end as name,
                 count(distinct visitor_id) as visitors from views group by 1) t
  ), '[]'::jsonb),
  'languages', coalesce((
    select jsonb_agg(row_to_json(t) order by t.visitors desc)
    from (select coalesce(language, 'unknown') as name, count(distinct visitor_id) as visitors from views group by 1 order by 2 desc limit 12) t
  ), '[]'::jsonb),
  'clicks', coalesce((
    select jsonb_agg(row_to_json(t) order by t.count desc)
    from (select name, label, path, count(*) as count, count(distinct visitor_id) as visitors
          from ev where kind = 'click' group by 1, 2, 3 order by 4 desc limit 40) t
  ), '[]'::jsonb),
  'events', coalesce((
    select jsonb_agg(row_to_json(t) order by t.count desc)
    from (select name, count(*) as count, count(distinct visitor_id) as visitors
          from ev where kind = 'event' group by 1 order by 2 desc limit 30) t
  ), '[]'::jsonb),
  'errors', coalesce((
    select jsonb_agg(row_to_json(t) order by t.count desc)
    from (select label as message, path, count(*) as count, max(at) as "lastSeen"
          from ev where kind = 'error' group by 1, 2 order by 3 desc limit 20) t
  ), '[]'::jsonb),
  'vitals', coalesce((
    select jsonb_agg(row_to_json(t))
    from (select name, count(*) as samples,
                 percentile_cont(0.75) within group (order by value) as p75,
                 round(100.0 * count(*) filter (where label = 'good') / nullif(count(*), 0), 1) as "goodShare"
          from vitals group by name) t
  ), '[]'::jsonb),
  'vitalsByPage', coalesce((
    select jsonb_agg(row_to_json(t) order by t.samples desc)
    from (select path,
                 count(*) as samples,
                 percentile_cont(0.75) within group (order by value) filter (where name = 'LCP') as lcp,
                 percentile_cont(0.75) within group (order by value) filter (where name = 'INP') as inp,
                 percentile_cont(0.75) within group (order by value) filter (where name = 'CLS') as cls,
                 percentile_cont(0.75) within group (order by value) filter (where name = 'TTFB') as ttfb
          from vitals group by path order by 2 desc limit 20) t
  ), '[]'::jsonb),
  'funnel', (
    select jsonb_build_object(
      'visited', count(distinct visitor_id),
      'join', count(distinct visitor_id) filter (where kind = 'pageview' and path = '/join'),
      'apply', count(distinct visitor_id) filter (where kind = 'pageview' and path like '/apply%'),
      'started', count(distinct visitor_id) filter (where kind = 'event' and name = 'form-start' and path like '/apply%'),
      'submitted', count(distinct visitor_id) filter (where kind = 'event' and name = 'apply-submit')
    )
    from ev
  ),
  'recent', coalesce((
    select jsonb_agg(row_to_json(t) order by t.at desc)
    from (select at, kind, path, name, label, country, city, device, browser from ev
          where kind in ('pageview', 'click', 'event', 'error') order by at desc limit 50) t
  ), '[]'::jsonb)
);
$$;

revoke all on function rush.site_insights(timestamptz) from public;
grant execute on function rush.site_insights(timestamptz) to authenticated;

-- Same function as 20261203120000_rush_link_visits.sql plus the site-event bucket. The browser sends
-- events in batches of up to 40, every few seconds at most, so 900 batches per IP per hour leaves
-- room for a dorm or lecture hall sharing one campus address.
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
    when 'site-event' then 900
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
    when 'site-event' then 3600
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
