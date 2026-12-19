CREATE OR REPLACE FUNCTION rush.router_cycle_of (
  p_kind text,
  p_id   text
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
  case p_kind
    when 'cycle' then
      select c.id into v_cycle from rush.rush_cycles c where c.id = p_id;
    when 'application' then
      select a.cycle_id into v_cycle from rush.applications a where a.id = p_id;
    when 'round' then
      select r.cycle_id into v_cycle from rush.rounds r where r.id = p_id;
    when 'event' then
      select e.cycle_id into v_cycle from rush.events e where e.id = p_id;
    when 'assignment' then
      select r.cycle_id into v_cycle
      from rush.evaluation_assignments ea join rush.rounds r on r.id = ea.round_id
      where ea.id = p_id;
    when 'group' then
      select g.cycle_id into v_cycle from rush.case_groups g where g.id = p_id;
    else
      raise exception 'unknown resource kind' using errcode = '22023';
  end case;
  return v_cycle;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."router_cycle_of"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."router_cycle_of"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.router_cycle_of(text, text) FROM authenticated;
