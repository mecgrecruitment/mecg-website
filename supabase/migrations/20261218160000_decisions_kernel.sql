-- Decisions, approvals, release and offer acceptance on the kernel (clean-slate
-- step 8a). One implementation per rule, reached two ways:
--   * cmd_* commands: kernel_begin replay, authz_require from the resource,
--     compare-and-set on the status the caller saw, write, kernel_emit, kernel_finish.
--   * the legacy RPCs (create_decision, approve_decision, release_decision,
--     release_decision_batch, respond_to_offer), now thin wrappers that keep their
--     old error codes and messages.
-- Errors from the commands: 42501 not allowed, 40001 stale (DETAIL is the current
-- decision/offer as JSON), P0001 rule broken (DETAIL is
-- {"code":..., "blockers":[{"code","message"}]}), P0002 not found, 22023 bad input.
--
-- Behavior changes, on purpose:
--   * Recording an outcome is the proposer's approval: the same transaction adds
--     it, so the decision starts APPROVED with one approval and the second,
--     different panel member locks it. Still exactly two people, as before (the
--     proposer used to click Approve as a separate step). The proposer cannot
--     approve again and nobody can approve twice; the commands refuse it, and the
--     legacy approve_decision answers with the current state like it always did
--     for a repeat. Approvals already stored are untouched.
--   * Release answers a stale expectation with the current status, so a second,
--     different command on a released decision cannot send mail again.
-- Offers are not expired by a job: the deadline is enforced when the applicant
-- answers, as before (nothing is written when a deadline passes).

-- ------------------------------------------------------- authz: decision kind
-- Same function as in the kernel migration plus the 'decision' resource, whose
-- cycle comes from the decision row.
create or replace function rush.authz_require(p_capability text, p_resource_kind text, p_resource_id text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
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
$$;

-- --------------------------------------------------------------------- helpers

-- Server-side text for each rule code, so the command error and the preflight
-- speak the same words. Unknown codes get a generic line.
create function rush.decision_blocker_message(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_code
    when 'ACTOR_CONFLICT' then 'You are recused. Ask another unconflicted panel member to review and release this outcome.'
    when 'APPLICATION_WITHDRAWN' then 'The applicant withdrew. Keep the outcome unreleased; review the dossier with the recruitment lead.'
    when 'EVIDENCE_NOT_READY' then 'Every weighted round needs two locked evaluations and a frozen round before this outcome can move.'
    when 'APPROVALS_REQUIRED' then 'Two active, unconflicted panel approvals are required before release.'
    when 'DECISION_NOT_LOCKED' then 'The outcome is not locked. Review the current recommendation and approvals.'
    when 'DECISION_MISSING' then 'The decision is unavailable. Refresh the board and review the applicant dossier.'
    when 'RELEASE_FORBIDDEN' then 'Your release permission changed. Ask the recruitment owner to check access before retrying.'
    when 'RELEASE_FAILED' then 'This outcome was not released. Ask the recruitment owner to investigate, then review and retry.'
    when 'CYCLE_NOT_IN_DECISION_LOCK' then 'Outcomes can only be recorded and approved while the cycle is in decision lock.'
    when 'DECISION_CLOSED' then 'This recommendation is already locked, released or replaced, so it cannot take another approval.'
    when 'ALREADY_APPROVED' then 'You already approved this recommendation.'
    when 'PROPOSER_CANNOT_APPROVE' then 'You recorded this outcome, which counts as your approval. One other panel member has to approve it.'
    when 'NO_OFFER' then 'There is no released offer for this application.'
    when 'OFFER_EXPIRED' then 'This offer has expired. Contact the club if you still want to respond.'
    when 'OFFER_ALREADY_ANSWERED' then 'This offer has already been answered.'
    else 'That change is not allowed right now.'
  end;
$$;

-- Raises P0001 with a structured DETAIL the UI can read.
create function rush.decision_rule(p_code text, p_message text default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_message text := coalesce(p_message, rush.decision_blocker_message(p_code));
begin
  raise exception '%', v_message using errcode = 'P0001',
    detail = jsonb_build_object('code', p_code,
      'blockers', jsonb_build_array(jsonb_build_object('code', p_code, 'message', v_message)))::text;
end;
$$;

-- Approvals that count: an active profile, still PANEL/OWNER in the cycle, not
-- recused from this applicant. One definition for approve, lock and release.
create function rush.decision_valid_approvals(p_decision_id text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)
  from rush.decision_approvals da
  join rush.decisions d on d.id = da.decision_id
  join rush.profiles p on p.id = da.approver_id and p.active
  where da.decision_id = p_decision_id
    and exists (select 1 from rush.memberships m
                where m.user_id = da.approver_id and m.cycle_id = d.cycle_id and m.active and m.role in ('PANEL', 'OWNER'))
    and not exists (select 1 from rush.conflict_declarations c
                    where c.application_id = d.application_id and c.declarer_id = da.approver_id);
$$;

-- The decision as the caller may see it. No names, reasons or other approvers.
create function rush.decision_snapshot(p_decision_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'decisionId', d.id, 'applicationId', d.application_id, 'cycleId', d.cycle_id,
    'outcome', d.outcome, 'status', d.status,
    'approvals', rush.decision_valid_approvals(d.id),
    'proposedByMe', d.created_by_id = rush.actor_id(),
    'approvedByMe', exists (select 1 from rush.decision_approvals a where a.decision_id = d.id and a.approver_id = rush.actor_id()))
  from rush.decisions d where d.id = p_decision_id;
$$;

-- Re-raises a structured rule error as the legacy code and message. p_context
-- picks the wording where the old functions differed.
create function rush.decision_legacy_raise(p_detail text, p_context text default '')
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_code text;
begin
  begin
    v_code := (p_detail::jsonb) ->> 'code';
  exception when others then
    v_code := null;
  end;
  case v_code
    when 'ACTOR_CONFLICT' then raise exception 'conflict declared' using errcode = '42501';
    when 'RELEASE_FORBIDDEN' then raise exception 'panel role required' using errcode = '42501';
    when 'DECISION_MISSING' then raise exception 'decision missing' using errcode = 'P0002';
    when 'NO_OFFER' then raise exception 'no released offer' using errcode = '42501';
    when 'CYCLE_NOT_IN_DECISION_LOCK' then
      raise exception '%', case p_context when 'approve' then 'cycle closed' else 'cycle not in decision lock' end using errcode = '55000';
    when 'APPLICATION_WITHDRAWN' then raise exception 'application withdrawn' using errcode = '55000';
    when 'EVIDENCE_NOT_READY' then
      raise exception 'complete and freeze two evaluations in every weighted round before deciding' using errcode = '55000';
    when 'DECISION_NOT_LOCKED', 'APPROVALS_REQUIRED' then raise exception 'decision not locked' using errcode = '55000';
    when 'DECISION_CLOSED' then raise exception 'decision closed' using errcode = '55000';
    when 'OFFER_EXPIRED' then raise exception 'offer expired' using errcode = '55000';
    when 'OFFER_ALREADY_ANSWERED' then raise exception 'offer already answered' using errcode = '55000';
    else raise exception 'decision rule violated' using errcode = '55000';
  end case;
end;
$$;

-- ------------------------------------------------------------ release readiness

-- The one preflight. The release command and the Hash board both read this.
-- items is the exact cohort a reviewed release names: every LOCKED decision in
-- the cycle (or in p_application_ids) with the blocker, if any, for the caller.
create function rush.decision_release_readiness(p_cycle_id text, p_application_ids text[] default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
  v_blockers jsonb;
  v_eligible integer;
  v_blocked integer;
  v_awaiting integer;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.authz_has('RELEASE', p_cycle_id) then raise exception 'panel role required' using errcode = '42501'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('decisionId', d.id, 'applicationId', d.application_id, 'outcome', d.outcome,
           'reasonCode', rush.decision_release_blocker(d.id)) order by d.id), '[]'::jsonb)
    into v_items
  from rush.decisions d
  where d.cycle_id = p_cycle_id and d.status = 'LOCKED'
    and (p_application_ids is null or d.application_id = any (p_application_ids));

  select count(*) filter (where x ->> 'reasonCode' is null), count(*) filter (where x ->> 'reasonCode' is not null)
    into v_eligible, v_blocked
  from jsonb_array_elements(v_items) x;

  select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'message', rush.decision_blocker_message(s.code), 'count', s.n)
           order by s.code), '[]'::jsonb)
    into v_blockers
  from (select x ->> 'reasonCode' as code, count(*) as n from jsonb_array_elements(v_items) x
        where x ->> 'reasonCode' is not null group by 1) s;

  select count(*) into v_awaiting
  from rush.decisions d
  where d.cycle_id = p_cycle_id and d.status in ('PENDING', 'APPROVED')
    and (p_application_ids is null or d.application_id = any (p_application_ids));

  return jsonb_build_object('cycleId', p_cycle_id, 'total', v_eligible + v_blocked, 'eligible', v_eligible,
    'blocked', v_blocked, 'awaitingApproval', v_awaiting, 'canRelease', v_eligible > 0,
    'blockers', v_blockers, 'items', v_items);
end;
$$;

-- Legacy preflight: same answer (it already returned {items}).
create or replace function rush.decision_release_preflight(target_cycle_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select rush.decision_release_readiness(target_cycle_id, null);
$$;

-- --------------------------------------------------------------- core: record

create function rush.decision_apply_record(
  p_command_id uuid, p_command text, p_application_id text, p_outcome text, p_reason text, p_enforce_none boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- -------------------------------------------------------------- core: approve

create function rush.decision_apply_approve(p_command_id uuid, p_command text, p_decision_id text, p_expected_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- -------------------------------------------------------------- core: release

create function rush.decision_apply_release(p_command_id uuid, p_command text, p_decision_id text, p_expected_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- Batch: one reviewed cohort, each applicant in its own subtransaction, so a
-- failure rolls back that applicant's application, decision, mail and event and
-- nothing else. The result names every applicant. Run again with the same
-- command id and the stored result comes back; run a new command and only the
-- still-locked outcomes move (mail is keyed per decision, so it never doubles).
create function rush.decision_apply_release_batch(p_command_id uuid, p_command text, p_cycle_id text, p_expected jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_current jsonb;
  v_expected jsonb;
  v_reason text;
  v_items jsonb := '[]'::jsonb;
  v_released integer := 0;
  v_skipped integer := 0;
  v_result jsonb;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.authz_has('RELEASE', p_cycle_id) then raise exception 'panel role required' using errcode = '42501'; end if;
  if p_expected is null or jsonb_typeof(p_expected) <> 'array' then raise exception 'invalid release snapshot' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_expected) x where jsonb_typeof(x) <> 'object'
    or jsonb_typeof(x -> 'decisionId') is distinct from 'string' or jsonb_typeof(x -> 'outcome') is distinct from 'string') then
    raise exception 'invalid release snapshot' using errcode = '22023';
  end if;
  -- Serialize batch releases in this cycle; single release's row lock coordinates with these.
  perform pg_advisory_xact_lock(hashtextextended('decision-release:' || p_cycle_id, 0));
  perform 1 from rush.decisions where cycle_id = p_cycle_id and status = 'LOCKED' order by id for update;
  select coalesce(jsonb_agg(jsonb_build_object('decisionId', x ->> 'decisionId', 'outcome', x ->> 'outcome', 'reasonCode', x -> 'reasonCode')
           order by x ->> 'decisionId'), '[]'::jsonb)
    into v_current from jsonb_array_elements(rush.decision_release_readiness(p_cycle_id) -> 'items') x;
  select coalesce(jsonb_agg(jsonb_build_object('decisionId', x ->> 'decisionId', 'outcome', x ->> 'outcome', 'reasonCode', x -> 'reasonCode')
           order by x ->> 'decisionId'), '[]'::jsonb)
    into v_expected from jsonb_array_elements(p_expected) x;
  if v_current <> v_expected then
    raise exception 'release cohort changed; review again' using errcode = '40001',
      detail = rush.decision_release_readiness(p_cycle_id)::text;
  end if;

  for d in
    select ds.id, ds.application_id, ds.outcome from rush.decisions ds
    join jsonb_array_elements(v_expected) x on x ->> 'decisionId' = ds.id
    where ds.cycle_id = p_cycle_id and ds.status = 'LOCKED' order by ds.id
  loop
    select x ->> 'reasonCode' into v_reason from jsonb_array_elements(v_expected) x where x ->> 'decisionId' = d.id;
    if v_reason is null then v_reason := rush.decision_release_blocker(d.id); end if;
    if v_reason is null then
      begin
        perform rush.decision_apply_release(p_command_id, p_command, d.id, null);
        v_released := v_released + 1;
      exception when others then
        -- Do not infer a conflict or readiness issue from an unrelated SQL error.
        if sqlstate in ('42501', '55000', 'P0001', 'P0002') then
          v_reason := coalesce(rush.decision_release_blocker(d.id), 'RELEASE_FAILED');
        else
          v_reason := 'RELEASE_FAILED';
        end if;
      end;
    end if;
    if v_reason is not null then v_skipped := v_skipped + 1; end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object('decisionId', d.id, 'applicationId', d.application_id,
      'outcome', d.outcome, 'reasonCode', v_reason, 'released', v_reason is null));
  end loop;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), p_cycle_id, 'DECISIONS_RELEASED_BATCH', 'RushCycle', p_cycle_id,
    jsonb_build_object('released', v_released, 'skipped', v_skipped, 'items', v_items));
  v_result := jsonb_build_object('released', v_released, 'skipped', v_skipped, 'items', v_items);
  -- Counts only: per-applicant events were written by each release.
  perform rush.kernel_emit(p_command_id, p_command, 'cycle', p_cycle_id, 'decision.batch_released',
    jsonb_build_object('released', v_released, 'skipped', v_skipped), p_cycle_id);
  return v_result;
end;
$$;

-- ----------------------------------------------------------------- core: offer

create function rush.offer_apply_respond(
  p_command_id uuid, p_command text, p_application_id text, p_accept boolean, p_enforce boolean, p_expected_response text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := rush.actor_id();
  v_app rush.applications%rowtype;
  v_response text;
  v_created integer := 0;
  v_snapshot jsonb;
begin
  if v_actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if p_accept is null then raise exception 'response required' using errcode = '22023'; end if;
  select a.* into v_app from rush.applications a where a.id = p_application_id for update;
  -- Someone else's application is reported as missing so ids cannot be probed.
  if v_app.id is null or not exists (select 1 from rush.pnms p where p.id = v_app.pnm_id and p.auth_user_id = v_actor) then
    raise exception 'no offer' using errcode = 'P0002';
  end if;
  if v_app.status <> 'OFFERED' or not exists (
       select 1 from rush.decisions d where d.application_id = v_app.id and d.outcome = 'OFFER' and d.status = 'RELEASED') then
    perform rush.decision_rule('NO_OFFER');
  end if;
  v_snapshot := jsonb_build_object('applicationId', v_app.id, 'response', v_app.offer_response,
    'respondedAt', v_app.offer_responded_at, 'expiresAt', v_app.offer_expires_at,
    'expired', v_app.offer_response is null and v_app.offer_expires_at is not null and v_app.offer_expires_at <= now());
  if p_enforce and v_app.offer_response is distinct from p_expected_response then
    raise exception 'This offer changed since you opened it.' using errcode = '40001', detail = v_snapshot::text;
  end if;
  if v_app.offer_response is not null then perform rush.decision_rule('OFFER_ALREADY_ANSWERED'); end if;
  if v_app.offer_expires_at is not null and v_app.offer_expires_at <= now() then perform rush.decision_rule('OFFER_EXPIRED'); end if;

  v_response := case when p_accept then 'ACCEPTED' else 'DECLINED' end;
  update rush.applications a set offer_response = v_response, offer_responded_at = now() where a.id = v_app.id;
  if p_accept then
    -- Accepting does not make anyone a member: the Board does that when it is
    -- ready. The five handoff items are created once (primary key per item).
    insert into rush.member_onboarding_items (application_id, item_key)
    select v_app.id, k from unnest(array['CONTACT_CONFIRMATION', 'ORIENTATION', 'COMMUNICATIONS_CHANNEL', 'PROFILE_SETUP', 'BOARD_HANDOFF']) k
    on conflict (application_id, item_key) do nothing;
    get diagnostics v_created = row_count;
  end if;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (v_actor, v_app.cycle_id, 'OFFER_RESPONSE', 'Application', v_app.id, jsonb_build_object('response', v_response));
  perform rush.kernel_emit(p_command_id, p_command, 'application', v_app.id,
    case when p_accept then 'offer.accepted' else 'offer.declined' end,
    jsonb_build_object('onboardingItemsCreated', v_created), v_app.cycle_id);
  return jsonb_build_object('applicationId', v_app.id, 'response', v_response, 'respondedAt', now(),
    'expiresAt', v_app.offer_expires_at, 'expired', false, 'onboardingItemsCreated', v_created);
end;
$$;

-- --------------------------------------------------------------------- commands

-- Records an outcome for an applicant. The expected state is "no outcome yet":
-- if one exists the caller gets 40001 with it.
create function rush.cmd_decision_record(p_command_id uuid, p_application_id text, p_outcome text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'decision.record', rush.kernel_input_hash(jsonb_build_array(p_application_id, p_outcome, p_reason)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  perform rush.authz_require('DECIDE', 'application', p_application_id);
  v_result := rush.decision_apply_record(p_command_id, 'decision.record', p_application_id, p_outcome, p_reason, true);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- A second independent approver. p_expected_status is the status the caller saw
-- (PENDING or APPROVED).
create function rush.cmd_decision_approve(p_command_id uuid, p_decision_id text, p_expected_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'decision.approve', rush.kernel_input_hash(jsonb_build_array(p_decision_id, p_expected_status)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  if p_expected_status is null then raise exception 'The current status is required' using errcode = '22023'; end if;
  perform rush.authz_require('DECIDE', 'decision', p_decision_id);
  v_result := rush.decision_apply_approve(p_command_id, 'decision.approve', p_decision_id, p_expected_status);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- Releases one locked outcome to the applicant and queues its mail.
create function rush.cmd_decision_release(p_command_id uuid, p_decision_id text, p_expected_status text default 'LOCKED')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'decision.release', rush.kernel_input_hash(jsonb_build_array(p_decision_id, p_expected_status)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  perform rush.authz_require('RELEASE', 'decision', p_decision_id);
  v_result := rush.decision_apply_release(p_command_id, 'decision.release', p_decision_id, coalesce(p_expected_status, 'LOCKED'));
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- Releases the reviewed cohort (p_items is the readiness `items` the caller
-- confirmed). 40001 if the cohort or any blocker changed since.
create function rush.cmd_decision_release_batch(p_command_id uuid, p_cycle_id text, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'decision.release_batch', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_items)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  perform rush.authz_require('RELEASE', 'cycle', p_cycle_id);
  v_result := rush.decision_apply_release_batch(p_command_id, 'decision.release_batch', p_cycle_id, p_items);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- The applicant answers an offer. p_expected_response is what they saw: null
-- (unanswered), ACCEPTED or DECLINED.
create function rush.cmd_offer_respond(p_command_id uuid, p_application_id text, p_accept boolean, p_expected_response text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'offer.respond', rush.kernel_input_hash(jsonb_build_array(p_application_id, p_accept, p_expected_response)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_result := rush.offer_apply_respond(p_command_id, 'offer.respond', p_application_id, p_accept, true, p_expected_response);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- ----------------------------------------------------------- legacy wrappers

create or replace function rush.create_decision(
  target_cycle_id text,
  target_application_id text,
  target_outcome rush.decision_outcome,
  decision_reason text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_detail text;
begin
  if not rush.has_cycle_role(target_cycle_id, array['PANEL', 'OWNER']::rush.member_role[]) then
    raise exception 'panel role required' using errcode = '42501';
  end if;
  if char_length(trim(decision_reason)) not between 1 and 4000 then
    raise exception 'reason required' using errcode = '22023';
  end if;
  if not exists (select 1 from rush.applications where id = target_application_id and cycle_id = target_cycle_id) then
    raise exception 'application missing' using errcode = 'P0002';
  end if;
  begin
    v_result := rush.decision_apply_record(null, null, target_application_id, target_outcome::text, decision_reason, false);
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    perform rush.decision_legacy_raise(v_detail, 'record');
  end;
  return v_result ->> 'decisionId';
end;
$$;

create or replace function rush.approve_decision(target_decision_id text)
returns table (locked boolean, approvals bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_detail text;
  v_cycle text;
begin
  select d.cycle_id into v_cycle from rush.decisions d where d.id = target_decision_id;
  if v_cycle is null then raise exception 'decision missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(v_cycle, array['PANEL', 'OWNER']::rush.member_role[]) then
    raise exception 'panel role required' using errcode = '42501';
  end if;
  begin
    v_result := rush.decision_apply_approve(null, null, target_decision_id, null);
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    -- The old function ignored a repeat approval; keep answering with the current state.
    if (v_detail::jsonb) ->> 'code' in ('ALREADY_APPROVED', 'PROPOSER_CANNOT_APPROVE') then
      v_result := rush.decision_snapshot(target_decision_id) || jsonb_build_object('locked', false);
      v_result := v_result || jsonb_build_object('locked', v_result ->> 'status' = 'LOCKED');
    else
      perform rush.decision_legacy_raise(v_detail, 'approve');
    end if;
  end;
  locked := (v_result ->> 'locked')::boolean;
  approvals := (v_result ->> 'approvals')::bigint;
  return next;
end;
$$;

create or replace function rush.release_decision(target_decision_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cycle text;
  v_detail text;
begin
  select d.cycle_id into v_cycle from rush.decisions d where d.id = target_decision_id;
  if v_cycle is null then raise exception 'decision missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(v_cycle, array['PANEL', 'OWNER']::rush.member_role[]) then
    raise exception 'panel role required' using errcode = '42501';
  end if;
  begin
    perform rush.decision_apply_release(null, null, target_decision_id, null);
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    perform rush.decision_legacy_raise(v_detail, 'release');
  end;
end;
$$;

create or replace function rush.release_decision_batch(target_cycle_id text, expected_decisions jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return rush.decision_apply_release_batch(null, null, target_cycle_id, expected_decisions);
end;
$$;

create or replace function rush.respond_to_offer(target_application_id text, accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_detail text;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if accept is null then raise exception 'response required' using errcode = '22023'; end if;
  begin
    perform rush.offer_apply_respond(null, null, target_application_id, accept, false, null);
  exception
    when sqlstate 'P0002' then
      -- Keep the old split: a missing application is "no offer", someone else's is forbidden.
      if exists (select 1 from rush.applications where id = target_application_id) then
        raise exception 'forbidden' using errcode = '42501';
      end if;
      raise;
    when sqlstate 'P0001' then
      get stacked diagnostics v_detail = pg_exception_detail;
      perform rush.decision_legacy_raise(v_detail, 'offer');
  end;
end;
$$;

-- ------------------------------------------------------- hash page queries
-- The two Hash pages used the service-role client for three things: the count
-- of eligible voters, the readiness of every applicant, and recusal counts, plus
-- the ids that already have a vote. These return only that, with the caller's own
-- authority. Neither returns a name, contact, note, vote value or voter id.
-- A panel-only viewer (blind) gets no recusal counts at all.

create function rush.q_hash_board(p_cycle_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_panel boolean;
  v_manage boolean;
  v_ops boolean;
  v_panel_only boolean;
  v_final boolean;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  v_panel := rush.authz_has('HASH_PANEL_ACCESS', p_cycle_id);
  v_manage := rush.authz_has('MANAGE_CYCLE', p_cycle_id);
  v_ops := rush.authz_has('RECRUITMENT_OPERATIONS', p_cycle_id);
  if not v_panel and not v_manage then raise exception 'forbidden' using errcode = '42501'; end if;
  v_panel_only := v_panel and not v_manage and not v_ops;
  v_final := exists (select 1 from rush.rush_cycles c where c.id = p_cycle_id and c.status = 'DECISION_LOCK');
  return jsonb_build_object(
    'panelOnly', v_panel_only,
    'activeMembersByRole', coalesce((select jsonb_object_agg(r.role, r.n)
        from (select m.role::text as role, count(*) as n from rush.memberships m
              where m.cycle_id = p_cycle_id and m.active group by m.role) r), '{}'::jsonb),
    'readiness', case when v_panel and v_final then rush.hash_decision_readiness(p_cycle_id) else '{}'::jsonb end,
    'recusalCounts', case when v_panel_only then '{}'::jsonb else coalesce((select jsonb_object_agg(s.application_id, s.n)
        from (select c.application_id, count(*) as n from rush.conflict_declarations c
              join rush.applications a on a.id = c.application_id
              where a.cycle_id = p_cycle_id group by c.application_id) s), '{}'::jsonb) end);
end;
$$;

create function rush.q_hash_deliberation(p_cycle_id text, p_stage text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_panel boolean;
  v_manage boolean;
  v_ops boolean;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  v_panel := rush.authz_has('HASH_PANEL_ACCESS', p_cycle_id);
  v_manage := rush.authz_has('MANAGE_CYCLE', p_cycle_id);
  v_ops := rush.authz_has('RECRUITMENT_OPERATIONS', p_cycle_id);
  if not v_panel and not v_manage then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'panelOnly', v_panel and not v_manage and not v_ops,
    'votedApplicationIds', case when p_stage in ('APPLICATION', 'SPEED_DATING', 'GROUP_CASE')
      then coalesce((select jsonb_agg(distinct v.application_id) from rush.hash_votes v
                     where v.cycle_id = p_cycle_id and v.stage = p_stage), '[]'::jsonb)
      else '[]'::jsonb end);
end;
$$;

-- --------------------------------------------------------------------- grants
-- Cores and helpers are reached through the commands and wrappers only.
revoke all on function rush.decision_blocker_message(text) from public, anon, authenticated;
revoke all on function rush.decision_rule(text, text) from public, anon, authenticated;
revoke all on function rush.decision_valid_approvals(text) from public, anon, authenticated;
revoke all on function rush.decision_snapshot(text) from public, anon, authenticated;
revoke all on function rush.decision_legacy_raise(text, text) from public, anon, authenticated;
revoke all on function rush.decision_apply_record(uuid, text, text, text, text, boolean) from public, anon, authenticated;
revoke all on function rush.decision_apply_approve(uuid, text, text, text) from public, anon, authenticated;
revoke all on function rush.decision_apply_release(uuid, text, text, text) from public, anon, authenticated;
revoke all on function rush.decision_apply_release_batch(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function rush.offer_apply_respond(uuid, text, text, boolean, boolean, text) from public, anon, authenticated;
revoke all on function rush.cmd_decision_record(uuid, text, text, text) from public, anon;
revoke all on function rush.cmd_decision_approve(uuid, text, text) from public, anon;
revoke all on function rush.cmd_decision_release(uuid, text, text) from public, anon;
revoke all on function rush.cmd_decision_release_batch(uuid, text, jsonb) from public, anon;
revoke all on function rush.cmd_offer_respond(uuid, text, boolean, text) from public, anon;
revoke all on function rush.decision_release_readiness(text, text[]) from public, anon;
revoke all on function rush.q_hash_board(text) from public, anon;
revoke all on function rush.q_hash_deliberation(text, text) from public, anon;
grant execute on function rush.cmd_decision_record(uuid, text, text, text) to authenticated;
grant execute on function rush.cmd_decision_approve(uuid, text, text) to authenticated;
grant execute on function rush.cmd_decision_release(uuid, text, text) to authenticated;
grant execute on function rush.cmd_decision_release_batch(uuid, text, jsonb) to authenticated;
grant execute on function rush.cmd_offer_respond(uuid, text, boolean, text) to authenticated;
grant execute on function rush.decision_release_readiness(text, text[]) to authenticated;
grant execute on function rush.q_hash_board(text) to authenticated;
grant execute on function rush.q_hash_deliberation(text, text) to authenticated;
