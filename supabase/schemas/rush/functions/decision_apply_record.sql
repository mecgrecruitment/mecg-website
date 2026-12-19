CREATE OR REPLACE FUNCTION rush.decision_apply_record (
  p_command_id     uuid,
  p_command        text,
  p_application_id text,
  p_outcome        text,
  p_reason         text,
  p_enforce_none   boolean
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_actor uuid := rush.actor_id();
  v_app rush.applications%rowtype;
  v_outcome rush.decision_outcome;
  v_reason text := trim(p_reason);
  v_existing text;
  v_id text;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  begin
    v_outcome := p_outcome::rush.decision_outcome;
  exception when others then
    raise exception 'Choose a valid outcome' using errcode = '22023';
  end;
  if v_reason is null or char_length(v_reason) not between 1 and 4000 then
    raise exception 'Give a reason of 1 to 4000 characters' using errcode = '22023';
  end if;
  select * into v_app from rush.applications where id = p_application_id for update;
  if v_app.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  if not rush.authz_has('DECIDE', v_app.cycle_id) then raise exception 'panel role required' using errcode = '42501'; end if;
  if exists (select 1 from rush.conflict_declarations where application_id = v_app.id and declarer_id = v_actor) then
    raise exception 'conflict declared' using errcode = '42501';
  end if;
  if p_enforce_none then
    select d.id into v_existing from rush.decisions d
    where d.application_id = v_app.id and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED');
    if v_existing is not null then
      raise exception 'This applicant already has an outcome recorded.' using errcode = '40001',
        detail = rush.decision_snapshot(v_existing)::text;
    end if;
  end if;
  if v_app.status = 'WITHDRAWN' then perform rush.decision_rule('APPLICATION_WITHDRAWN'); end if;
  if not exists (select 1 from rush.rush_cycles where id = v_app.cycle_id and status = 'DECISION_LOCK') then
    perform rush.decision_rule('CYCLE_NOT_IN_DECISION_LOCK');
  end if;
  if not rush.is_decision_ready(v_app.id) then perform rush.decision_rule('EVIDENCE_NOT_READY'); end if;

  insert into rush.decisions (cycle_id, application_id, outcome, reason, created_by_id)
  values (v_app.cycle_id, v_app.id, v_outcome, v_reason, v_actor)
  returning id into v_id;
  -- Recording is the proposer's approval; one other panel member locks it.
  insert into rush.decision_approvals (decision_id, approver_id) values (v_id, v_actor);
  update rush.decisions set status = 'APPROVED' where id = v_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (v_actor, v_app.cycle_id, 'DECISION_CREATED', 'Decision', v_id);
  v_result := rush.decision_snapshot(v_id);
  -- Ids only: never the reason text, and never the outcome or status. The event log
  -- is readable beyond the people who may see a decision (and cannot be edited), so
  -- an outcome must not travel in it. Who may read decision events: see
  -- rush.event_is_restricted.
  perform rush.kernel_emit(p_command_id, p_command, 'decision', v_id, 'decision.recorded',
    jsonb_build_object('applicationId', v_app.id), v_app.cycle_id);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_apply_record"(uuid, text, text, text, text, boolean) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_apply_record"(uuid, text, text, text, text, boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_apply_record(uuid, text, text, text, text, boolean) FROM authenticated;
