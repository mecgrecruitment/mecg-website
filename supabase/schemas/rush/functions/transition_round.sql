CREATE OR REPLACE FUNCTION rush.transition_round (
  p_command_id      uuid,
  p_round_id        text,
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
  v_to rush.round_status;
  v_tr rush.state_transitions%rowtype;
  v_overridden jsonb;
  v_result jsonb;
  v_reason text := nullif(btrim(coalesce(p_override_reason, '')), '');
begin
  v_replay := rush.kernel_begin(p_command_id, 'round.transition', rush.kernel_input_hash(jsonb_build_array(p_round_id, p_to, p_expected_status, p_override_reason)));
  if v_replay is not null then
    return v_replay;
  end if;
  v_cycle := rush.authz_require('MANAGE_CYCLE', 'round', p_round_id);
  if p_expected_status is null or p_to is null then
    raise exception 'expected status and target status are required' using errcode = '22023';
  end if;
  begin
    v_to := p_to::rush.round_status;
    perform p_expected_status::rush.round_status;
  exception when invalid_text_representation then
    raise exception 'unknown round status' using errcode = '22023';
  end;
  -- Hold the cycle row so its status cannot move under the check below.
  perform 1 from rush.rush_cycles c where c.id = v_cycle for share;
  select r.status::text into v_from from rush.rounds r where r.id = p_round_id for update;
  if v_from is distinct from p_expected_status then
    raise exception 'round status changed' using errcode = '40001',
      detail = jsonb_build_object('id', p_round_id, 'cycleId', v_cycle, 'status', v_from, 'expectedStatus', p_expected_status)::text;
  end if;
  if v_from = p_to then
    v_result := jsonb_build_object('id', p_round_id, 'from', v_from, 'to', p_to, 'status', v_from, 'changed', false, 'override', false);
    perform rush.kernel_finish(p_command_id, v_result);
    return v_result;
  end if;
  select * into v_tr from rush.state_transitions t where t.machine = 'round' and t.from_state = v_from and t.to_state = p_to;
  if not found then
    raise exception 'Cannot move a round from % to %.', v_from, p_to using errcode = 'P0001',
      detail = jsonb_build_object('blockers', jsonb_build_array(jsonb_build_object('code', 'ILLEGAL_TRANSITION',
        'severity', 'blocker', 'overridable', false, 'message', format('A round cannot move from %s to %s.', v_from, p_to),
        'fix', null, 'fixId', null, 'count', null)))::text;
  end if;
  if v_tr.capability <> 'MANAGE_CYCLE' then
    perform rush.authz_require(v_tr.capability, 'round', p_round_id);
  end if;

  v_overridden := rush.transition_enforce(rush.transition_blockers('round', p_round_id, p_to), p_override_reason, v_cycle,
    format('move the round to %s', p_to));

  update rush.rounds set status = v_to where id = p_round_id;
  -- Closing grading locks submitted work (unchanged from set_round_status).
  if p_to = 'FROZEN' then
    update rush.evaluations e set status = 'LOCKED'
    from rush.evaluation_assignments a
    where e.assignment_id = a.id and a.round_id = p_round_id and e.status = 'SUBMITTED';
    update rush.evaluation_assignments set status = 'LOCKED' where round_id = p_round_id and status = 'SUBMITTED';
  end if;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), v_cycle, 'ROUND_STATUS_CHANGED', 'Round', p_round_id,
    jsonb_build_object('from', v_from, 'to', p_to, 'via', 'transition_round')
      || case when jsonb_array_length(v_overridden) > 0
              then jsonb_build_object('override', true, 'overriddenBlockers', v_overridden, 'overrideReason', v_reason)
              else '{}'::jsonb end);
  perform rush.kernel_emit(p_command_id, 'round.transition', 'round', p_round_id,
    case when jsonb_array_length(v_overridden) > 0 then 'round.transition_overridden' else 'round.transitioned' end,
    -- The free-text reason is NOT stored here: event_log is immutable and has no
    -- retention. It lives in the audit_events row above.
    jsonb_build_object('from', v_from, 'to', p_to)
      || case when jsonb_array_length(v_overridden) > 0 then jsonb_build_object('override', true, 'overriddenBlockers', v_overridden) else '{}'::jsonb end,
    v_cycle);
  v_result := jsonb_build_object('id', p_round_id, 'from', v_from, 'to', p_to, 'status', p_to, 'changed', true,
    'override', jsonb_array_length(v_overridden) > 0);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."transition_round"(uuid, text, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."transition_round"(uuid, text, text, text, text) FROM PUBLIC;
