-- Which functions the public API keys can reach, the coffee chat rate limit and
-- the live page list. All rows are synthetic.
begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(9);

-- "alter default privileges in schema rush ... from public" cannot remove
-- Postgres's global EXECUTE default, and anon has usage on rush. So every new
-- rush function needs its own revoke: this list is the whole allowlist.
select extensions.is(
  (select coalesce(string_agg(p.proname, ',' order by p.proname), '')
   from pg_proc p
   where p.pronamespace = 'rush'::regnamespace and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('anon', p.oid, 'EXECUTE')
     and p.proname not in (
       'client_feedback_form', 'event_for_token', 'public_projects', 'public_recruitment',
       'submit_client_feedback', 'submit_interest')),
  '', 'no other rush function is callable without signing in');

select extensions.ok(not has_function_privilege('authenticated', 'rush.record_link_visit(text)', 'EXECUTE')
  and has_function_privilege('service_role', 'rush.record_link_visit(text)', 'EXECUTE'),
  'link visits are recorded by the service role only');
select extensions.ok(not has_function_privilege('authenticated', 'rush.record_site_events(jsonb)', 'EXECUTE')
  and has_function_privilege('service_role', 'rush.record_site_events(jsonb)', 'EXECUTE'),
  'site events are recorded by the service role only');
select extensions.ok(not has_function_privilege('anon', 'rush.request_coffee_chat(text,text,text,text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'rush.request_coffee_chat(text,text,text,text,text,text)', 'EXECUTE')
  and has_function_privilege('service_role', 'rush.request_coffee_chat(text,text,text,text,text,text)', 'EXECUTE'),
  'coffee chat requests go through the rate-limited route only');

select extensions.is(
  (select count(*) filter (where ok) from (select rush.check_rate_limit('coffee-chat:audit-test') as ok from generate_series(1, 61)) t),
  60::bigint, 'one shared address gets sixty coffee chat requests an hour');
select extensions.is(
  (select count(*) filter (where ok) from (select rush.check_rate_limit('coffee-chat-email:audit@example.invalid') as ok from generate_series(1, 6)) t),
  5::bigint, 'the per-email limit is unchanged');

-- Twelve quiet paths and one busy one.
insert into rush.site_events(kind, visitor_id, session_id, page_id, path)
select 'pageview', gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), '/audit-' || lpad(n::text, 2, '0')
from generate_series(1, 12) n;
insert into rush.site_events(kind, visitor_id, session_id, page_id, path)
select 'pageview', gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), '/audit-zz-busy' from generate_series(1, 50);
select extensions.is(rush.site_insights(now() - interval '1 hour') #>> '{live,pages,0,path}', '/audit-zz-busy',
  'the live list leads with the busiest page');
select extensions.is(jsonb_array_length(rush.site_insights(now() - interval '1 hour') #> '{live,pages}'), 10, 'the live list holds ten pages');
select extensions.ok(has_function_privilege('authenticated', 'rush.site_insights(timestamptz)', 'EXECUTE'),
  'the admin page can still read insights');

select * from extensions.finish();
rollback;
