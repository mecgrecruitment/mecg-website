CREATE OR REPLACE FUNCTION rush.transition_round_internal (
  p_round_id    text,
  p_to          text,
  p_reason_code text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_round rush.rounds%rowtype;
  v_to rush.round_status;
begin
  if p_reason_code is null or p_reason_code !~ '^[A-Z][A-Z_]{1,59}$' then
    raise exception 'reason code required' using errcode = '22023';
  end if;
  v_to := p_to::rush.round_status;
  select * into v_round from rush.rounds where id = p_round_id for update;
  if v_round.id is null then
    raise exception 'round missing' using errcode = 'P0002';
  end if;
  if v_round.status = v_to then
    return false;
  end if;
  if v_round.kind <> 'APPLICATION_SCREEN' then
    raise exception 'internal round moves are for screening rounds only' using errcode = '55000';
  end if;
  if not exists (select 1 from rush.state_transitions t
                 where t.machine = 'screening_round' and t.from_state = v_round.status::text and t.to_state = p_to) then
    raise exception 'Cannot move a screening round from % to %.', v_round.status, p_to using errcode = '55000';
  end if;
  update rush.rounds set status = v_to, updated_at = now() where id = p_round_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), v_round.cycle_id, 'ROUND_STATUS_CHANGED', 'Round', p_round_id,
    jsonb_build_object('from', v_round.status, 'to', p_to, 'via', 'transition_round_internal', 'reason', p_reason_code));
  perform rush.kernel_emit(null, null, 'round', p_round_id, 'round.transitioned',
    jsonb_build_object('from', v_round.status, 'to', p_to, 'via', 'screening', 'reason', p_reason_code), v_round.cycle_id);
  return true;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."transition_round_internal"(text, text, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."transition_round_internal"(text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.transition_round_internal(text, text, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.transition_round_internal(text, text, text) FROM service_role;
