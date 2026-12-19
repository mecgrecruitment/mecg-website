CREATE OR REPLACE FUNCTION rush.record_link_visit (
  link_source text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_source text := lower(trim(link_source));
begin
  if v_source is null or v_source !~ '^[a-z0-9][a-z0-9-]{0,47}$' then
    raise exception 'invalid link source' using errcode = '22023';
  end if;
  insert into rush.link_visits (source, day, visits)
  values (v_source, (now() at time zone 'America/Detroit')::date, 1)
  on conflict (source, day) do update set visits = rush.link_visits.visits + 1;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."record_link_visit"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."record_link_visit"(text) FROM PUBLIC;
