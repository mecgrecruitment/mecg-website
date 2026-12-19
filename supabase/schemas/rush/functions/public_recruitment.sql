CREATE OR REPLACE FUNCTION rush.public_recruitment()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare cycle_row rush.rush_cycles%rowtype;
begin
  select * into cycle_row from rush.rush_cycles
  where status in ('DRAFT','OPEN','IN_PROCESS')
  order by created_at desc limit 1;
  if cycle_row.id is null then
    return jsonb_build_object('cycle', null, 'events', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'cycle', jsonb_build_object('id', cycle_row.id, 'name', cycle_row.name, 'status', cycle_row.status, 'opensAt', cycle_row.opens_at, 'closesAt', cycle_row.closes_at),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'name', e.name, 'kind', e.kind, 'visibility', e.visibility,
        'startsAt', e.starts_at, 'endsAt', e.ends_at, 'location', e.location
      ) order by e.starts_at)
      from rush.events e
      where e.cycle_id = cycle_row.id and e.status = 'PUBLISHED' and e.visibility = 'PUBLIC'
    ), '[]'::jsonb)
  );
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."public_recruitment"() TO "anon", "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."public_recruitment"() FROM PUBLIC;
