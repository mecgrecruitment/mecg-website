CREATE OR REPLACE FUNCTION rush.site_insights (
  p_since timestamp with time zone
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."site_insights"(timestamp WITH time zone) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."site_insights"(timestamp WITH time zone) FROM PUBLIC;
