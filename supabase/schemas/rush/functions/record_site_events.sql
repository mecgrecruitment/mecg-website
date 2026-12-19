CREATE OR REPLACE FUNCTION rush.record_site_events (
  p_events jsonb
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."record_site_events"(jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."record_site_events"(jsonb) FROM PUBLIC;
