CREATE OR REPLACE FUNCTION rush.decision_apply_approve (
  p_command_id      uuid,
  p_command         text,
  p_decision_id     text,
  p_expected_status text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_actor uuid := rush.actor_id();
  d rush.decisions%rowtype;
  v_valid bigint;
  v_locked boolean;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into d from rush.decisions where id = p_decision_id for update;
  if d.id is null then raise exception 'decision missing' using errcode = 'P0002'; end if;
  if not rush.authz_has('DECIDE', d.cycle_id) then raise exception 'panel role required' using errcode = '42501'; end if;
  if exists (select 1 from rush.conflict_declarations where application_id = d.application_id and declarer_id = v_actor) then
    raise exception 'conflict declared' using errcode = '42501';
  end if;
  if p_expected_status is not null and d.status::text <> p_expected_status then
    raise exception 'This recommendation changed since you opened it.' using errcode = '40001',
      detail = rush.decision_snapshot(d.id)::text;
  end if;
  if d.status not in ('PENDING', 'APPROVED') then perform rush.decision_rule('DECISION_CLOSED'); end if;
  -- The proposer's approval was added when they recorded the outcome. (A decision
  -- recorded before that rule has no such row; its proposer may still approve once.)
  if exists (select 1 from rush.decision_approvals where decision_id = d.id and approver_id = v_actor) then
    perform rush.decision_rule(case when d.created_by_id = v_actor then 'PROPOSER_CANNOT_APPROVE' else 'ALREADY_APPROVED' end);
  end if;
  if exists (select 1 from rush.applications where id = d.application_id and status = 'WITHDRAWN') then
    perform rush.decision_rule('APPLICATION_WITHDRAWN');
  end if;
  if not exists (select 1 from rush.rush_cycles where id = d.cycle_id and status = 'DECISION_LOCK') then
    perform rush.decision_rule('CYCLE_NOT_IN_DECISION_LOCK');
  end if;
  if not rush.is_decision_ready(d.application_id) then perform rush.decision_rule('EVIDENCE_NOT_READY'); end if;

  insert into rush.decision_approvals (decision_id, approver_id) values (d.id, v_actor);
  v_valid := rush.decision_valid_approvals(d.id);
  v_locked := v_valid >= 2;
  update rush.decisions
  set status = case when v_locked then 'LOCKED'::rush.decision_status else 'APPROVED'::rush.decision_status end,
      locked_at = case when v_locked then now() else null end
  where id = d.id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (v_actor, d.cycle_id, case when v_locked then 'DECISION_LOCKED' else 'DECISION_APPROVED' end,
          'Decision', d.id, jsonb_build_object('validApprovals', v_valid));
  perform rush.kernel_emit(p_command_id, p_command, 'decision', d.id,
    case when v_locked then 'decision.locked' else 'decision.approved' end,
    jsonb_build_object('applicationId', d.application_id), d.cycle_id);
  v_result := rush.decision_snapshot(d.id) || jsonb_build_object('locked', v_locked);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_apply_approve"(uuid, text, text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_apply_approve"(uuid, text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_apply_approve(uuid, text, text, text) FROM authenticated;
