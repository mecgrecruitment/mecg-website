CREATE OR REPLACE FUNCTION rush.cycle_readiness (
  p_cycle_id text,
  p_to       text DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_cycle text := rush.authz_require('MANAGE_CYCLE', 'cycle', p_cycle_id);
  v_from text;
  v_to text := p_to;
  v_blockers jsonb;
begin
  select c.status::text into v_from from rush.rush_cycles c where c.id = v_cycle;
  if v_to is null then
    select t.to_state into v_to from rush.state_transitions t where t.machine = 'cycle' and t.from_state = v_from limit 1;
  end if;
  if v_to is null or not exists (select 1 from rush.state_transitions t where t.machine = 'cycle' and t.from_state = v_from and t.to_state = v_to) then
    return jsonb_build_object('cycleId', v_cycle, 'from', v_from, 'to', v_to, 'legal', false, 'ready', false,
      'canOverride', false, 'blockers', '[]'::jsonb);
  end if;
  v_blockers := rush.transition_blockers('cycle', v_cycle, v_to);
  return jsonb_build_object('cycleId', v_cycle, 'from', v_from, 'to', v_to, 'legal', true,
    'ready', not exists (select 1 from jsonb_array_elements(v_blockers) b where b->>'severity' = 'blocker'),
    'canOverride', rush.transition_override_allowed(v_cycle)
      and not exists (select 1 from jsonb_array_elements(v_blockers) b where b->>'severity' = 'blocker' and (b->>'overridable')::boolean is not true),
    'capability', (select t.capability from rush.state_transitions t where t.machine = 'cycle' and t.from_state = v_from and t.to_state = v_to),
    'blockers', v_blockers);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cycle_readiness"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cycle_readiness"(text, text) FROM PUBLIC;
