CREATE OR REPLACE FUNCTION rush.round_readiness (
  p_round_id text,
  p_to       text DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_cycle text := rush.authz_require('MANAGE_CYCLE', 'round', p_round_id);
  v_from text;
  v_to text := p_to;
  v_blockers jsonb;
begin
  select r.status::text into v_from from rush.rounds r where r.id = p_round_id;
  if v_to is null then
    select t.to_state into v_to from rush.state_transitions t where t.machine = 'round' and t.from_state = v_from limit 1;
  end if;
  if v_to is null or not exists (select 1 from rush.state_transitions t where t.machine = 'round' and t.from_state = v_from and t.to_state = v_to) then
    return jsonb_build_object('roundId', p_round_id, 'cycleId', v_cycle, 'from', v_from, 'to', v_to, 'legal', false,
      'ready', false, 'canOverride', false, 'blockers', '[]'::jsonb);
  end if;
  v_blockers := rush.transition_blockers('round', p_round_id, v_to);
  return jsonb_build_object('roundId', p_round_id, 'cycleId', v_cycle, 'from', v_from, 'to', v_to, 'legal', true,
    'ready', not exists (select 1 from jsonb_array_elements(v_blockers) b where b->>'severity' = 'blocker'),
    'canOverride', rush.transition_override_allowed(v_cycle)
      and not exists (select 1 from jsonb_array_elements(v_blockers) b where b->>'severity' = 'blocker' and (b->>'overridable')::boolean is not true),
    'blockers', v_blockers);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."round_readiness"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."round_readiness"(text, text) FROM PUBLIC;
