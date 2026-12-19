CREATE OR REPLACE FUNCTION rush.transition_cycle (
  p_command_id      uuid,
  p_cycle_id        text,
  p_to              text,
  p_expected_status text,
  p_override_reason text DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb;
  v_cycle text;
  v_from text;
  v_to rush.cycle_status;
  v_tr rush.state_transitions%rowtype;
  v_overridden jsonb;
  v_result jsonb;
  v_reason text := nullif(btrim(coalesce(p_override_reason, '')), '');
begin
  v_replay := rush.kernel_begin(p_command_id, 'cycle.transition', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_to, p_expected_status, p_override_reason)));
  if v_replay is not null then
    return v_replay;
  end if;
  -- The cycle comes from the resource row; the minimum capability for the machine
  -- is checked before legality so an outsider learns nothing about state.
  v_cycle := rush.authz_require('MANAGE_CYCLE', 'cycle', p_cycle_id);
  if p_expected_status is null or p_to is null then
    raise exception 'expected status and target status are required' using errcode = '22023';
  end if;
  begin
    v_to := p_to::rush.cycle_status;
    perform p_expected_status::rush.cycle_status;
  exception when invalid_text_representation then
    raise exception 'unknown cycle status' using errcode = '22023';
  end;
  select c.status::text into v_from from rush.rush_cycles c where c.id = v_cycle for update;
  if v_from is distinct from p_expected_status then
    raise exception 'cycle status changed' using errcode = '40001',
      detail = jsonb_build_object('id', v_cycle, 'status', v_from, 'expectedStatus', p_expected_status)::text;
  end if;
  if v_from = p_to then
    v_result := jsonb_build_object('id', v_cycle, 'from', v_from, 'to', p_to, 'status', v_from, 'changed', false, 'override', false);
    perform rush.kernel_finish(p_command_id, v_result);
    return v_result;
  end if;
  select * into v_tr from rush.state_transitions t where t.machine = 'cycle' and t.from_state = v_from and t.to_state = p_to;
  if not found then
    raise exception 'Cannot move a cycle from % to %.', v_from, p_to using errcode = 'P0001',
      detail = jsonb_build_object('blockers', jsonb_build_array(jsonb_build_object('code', 'ILLEGAL_TRANSITION',
        'severity', 'blocker', 'overridable', false, 'message', format('A cycle cannot move from %s to %s.', v_from, p_to),
        'fix', null, 'fixId', null, 'count', null)))::text;
  end if;
  if v_tr.capability <> 'MANAGE_CYCLE' then
    perform rush.authz_require(v_tr.capability, 'cycle', v_cycle);
  end if;

  v_overridden := rush.transition_enforce(rush.transition_blockers('cycle', v_cycle, p_to), p_override_reason, v_cycle,
    format('move the cycle to %s', p_to));

  update rush.rush_cycles set status = v_to where id = v_cycle;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), v_cycle, 'CYCLE_STATUS_CHANGED', 'RushCycle', v_cycle,
    jsonb_build_object('from', v_from, 'to', p_to, 'via', 'transition_cycle')
      || case when jsonb_array_length(v_overridden) > 0
              then jsonb_build_object('override', true, 'overriddenBlockers', v_overridden, 'overrideReason', v_reason)
              else '{}'::jsonb end);
  perform rush.kernel_emit(p_command_id, 'cycle.transition', 'cycle', v_cycle,
    case when jsonb_array_length(v_overridden) > 0 then 'cycle.transition_overridden' else 'cycle.transitioned' end,
    -- The free-text reason is NOT stored here: event_log is immutable and has no
    -- retention. It lives in the audit_events row above.
    jsonb_build_object('from', v_from, 'to', p_to)
      || case when jsonb_array_length(v_overridden) > 0 then jsonb_build_object('override', true, 'overriddenBlockers', v_overridden) else '{}'::jsonb end,
    v_cycle);
  v_result := jsonb_build_object('id', v_cycle, 'from', v_from, 'to', p_to, 'status', p_to, 'changed', true,
    'override', jsonb_array_length(v_overridden) > 0);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."transition_cycle"(uuid, text, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."transition_cycle"(uuid, text, text, text, text) FROM PUBLIC;
