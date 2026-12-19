CREATE OR REPLACE FUNCTION rush.decision_apply_release (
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
  v_reason text;
begin
  if v_actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into d from rush.decisions where id = p_decision_id for update;
  if d.id is null then raise exception 'decision missing' using errcode = 'P0002'; end if;
  if not rush.authz_has('RELEASE', d.cycle_id) then raise exception 'panel role required' using errcode = '42501'; end if;
  if exists (select 1 from rush.conflict_declarations where application_id = d.application_id and declarer_id = v_actor) then
    raise exception 'conflict declared' using errcode = '42501';
  end if;
  if p_expected_status is not null and d.status::text <> p_expected_status then
    raise exception 'This outcome changed since you opened it.' using errcode = '40001',
      detail = rush.decision_snapshot(d.id)::text;
  end if;
  -- Serialize with a withdrawal, then judge every release rule once.
  perform 1 from rush.applications where id = d.application_id for update;
  v_reason := rush.decision_release_blocker(d.id);
  if v_reason is not null then perform rush.decision_rule(v_reason); end if;

  update rush.applications
  set status = case d.outcome when 'OFFER' then 'OFFERED'::rush.application_status
                              when 'WAITLIST' then 'WAITLISTED'::rush.application_status
                              when 'REJECT' then 'REJECTED'::rush.application_status
                              else 'FINAL_REVIEW'::rush.application_status end
  where id = d.application_id;
  update rush.decisions set status = 'RELEASED', released_at = now() where id = d.id and status = 'LOCKED';
  -- The ledger row's trigger queues the mail job in this transaction. Its
  -- (decision, template, version) key makes a second release attempt a no-op.
  insert into rush.notification_outbox (cycle_id, application_id, decision_id, recipient, template_key, template_version, idempotency_key)
  select d.cycle_id, d.application_id, d.id, p.contact, 'DECISION_RELEASED', 1, 'decision-release:' || d.id
  from rush.applications a join rush.pnms p on p.id = a.pnm_id where a.id = d.application_id
  on conflict (decision_id, template_key, template_version) do nothing;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (v_actor, d.cycle_id, 'DECISION_RELEASED', 'Decision', d.id);
  perform rush.kernel_emit(p_command_id, p_command, 'decision', d.id, 'decision.released',
    jsonb_build_object('applicationId', d.application_id), d.cycle_id);
  return jsonb_build_object('decisionId', d.id, 'applicationId', d.application_id, 'cycleId', d.cycle_id,
    'outcome', d.outcome, 'status', 'RELEASED', 'released', true,
    'queued', exists (select 1 from rush.notification_outbox o where o.decision_id = d.id and o.template_key = 'DECISION_RELEASED'));
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_apply_release"(uuid, text, text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_apply_release"(uuid, text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_apply_release(uuid, text, text, text) FROM authenticated;
