CREATE OR REPLACE FUNCTION rush.declare_conflict (
  target_application_id text,
  conflict_reason       text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_cycle text;
  released_id text;
  recused rush.evaluation_assignments%rowtype;
  replacement uuid;
  replacement_assignment_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if char_length(trim(conflict_reason)) not between 1 and 1000 then raise exception 'invalid reason' using errcode = '22023'; end if;
  select cycle_id into target_cycle from rush.applications where id = target_application_id for update;
  if target_cycle is null or not rush.has_cycle_role(target_cycle, array['MEMBER','BOARD','PANEL','OWNER','RECRUITMENT_COMMITTEE']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into rush.conflict_declarations (application_id, declarer_id, reason)
  values (target_application_id, actor, trim(conflict_reason))
  on conflict (application_id, declarer_id) do update set reason = excluded.reason;

  update rush.evaluations e set status = 'VOID', voided_at = now()
  from rush.evaluation_assignments a
  where e.assignment_id = a.id and a.application_id = target_application_id
    and e.evaluator_id = actor and e.status in ('DRAFT','SUBMITTED','LOCKED');

  for recused in
    update rush.evaluation_assignments
    set status = 'RECUSED', updated_at = now()
    where application_id = target_application_id and evaluator_id = actor and status <> 'RECUSED'
    returning *
  loop
    replacement := null;
    replacement_assignment_id := null;
    select m.user_id into replacement
    from rush.memberships m
    join rush.profiles p on p.id = m.user_id and p.active
    where m.cycle_id = target_cycle and m.active
      and m.role in ('MEMBER','BOARD','PANEL','OWNER')
      and m.user_id <> actor
      and not exists (select 1 from rush.conflict_declarations c where c.application_id = target_application_id and c.declarer_id = m.user_id)
      and not exists (select 1 from rush.evaluation_assignments ea where ea.round_id = recused.round_id and ea.application_id = target_application_id and ea.evaluator_id = m.user_id)
      and not rush.is_enrolled_screening_reviewer(target_cycle, m.user_id)
    order by (
      select count(*) from rush.evaluation_assignments load
      join rush.rounds lr on lr.id = load.round_id
      where load.evaluator_id = m.user_id and lr.cycle_id = target_cycle and load.status in ('ASSIGNED','IN_PROGRESS')
    ), m.user_id
    limit 1;

    if replacement is not null then
      insert into rush.evaluation_assignments (round_id, application_id, evaluator_id)
      values (recused.round_id, target_application_id, replacement)
      returning id into replacement_assignment_id;
      insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
      values (actor, target_cycle, 'EVALUATOR_REPLACED_AFTER_CONFLICT', 'EvaluationAssignment', replacement_assignment_id,
              jsonb_build_object('recusedAssignmentId', recused.id, 'replacementEvaluatorId', replacement));
    else
      insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
      values (actor, target_cycle, 'EVALUATOR_REPLACEMENT_REQUIRED', 'EvaluationAssignment', recused.id,
              jsonb_build_object('applicationId', target_application_id, 'roundId', recused.round_id));
    end if;
  end loop;

  delete from rush.decision_approvals da using rush.decisions d
  where da.decision_id = d.id and da.approver_id = actor and d.application_id = target_application_id
    and d.status in ('PENDING','APPROVED','LOCKED');
  update rush.decisions set status = 'PENDING', locked_at = null
  where application_id = target_application_id and status in ('APPROVED','LOCKED');
  if found then update rush.applications set status = 'FINAL_REVIEW' where id = target_application_id; end if;
  select id into released_id from rush.decisions
  where application_id = target_application_id and status = 'RELEASED' order by released_at desc limit 1;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, target_cycle,
          case when released_id is null then 'CONFLICT_DECLARED' else 'CONFLICT_DECLARED_AFTER_RELEASE' end,
          'Application', target_application_id,
          case when released_id is null then '{}'::jsonb else jsonb_build_object('decisionId', released_id, 'requiresReview', true) end);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."declare_conflict"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."declare_conflict"(text, text) FROM PUBLIC;
