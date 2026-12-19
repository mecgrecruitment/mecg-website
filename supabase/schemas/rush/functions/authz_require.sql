CREATE OR REPLACE FUNCTION rush.authz_require (
  p_capability    text,
  p_resource_kind text,
  p_resource_id   text
)
  RETURNS text
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_cycle text;
begin
  case lower(coalesce(p_resource_kind, ''))
    when 'cycle' then
      select c.id into v_cycle from rush.rush_cycles c where c.id = p_resource_id;
    when 'application' then
      select a.cycle_id into v_cycle from rush.applications a where a.id = p_resource_id;
    when 'round' then
      select r.cycle_id into v_cycle from rush.rounds r where r.id = p_resource_id;
    when 'event' then
      select e.cycle_id into v_cycle from rush.events e where e.id = p_resource_id;
    when 'decision' then
      select d.cycle_id into v_cycle from rush.decisions d where d.id = p_resource_id;
    else
      raise exception 'forbidden' using errcode = '42501';
  end case;
  if v_cycle is null or not rush.authz_has(p_capability, v_cycle) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v_cycle;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."authz_require"(text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."authz_require"(text, text, text) FROM PUBLIC;
