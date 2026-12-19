CREATE OR REPLACE FUNCTION rush.verify_full_workflow (
  owner_id     uuid,
  panel_id     uuid,
  applicant_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_cycle_id text; round_id text; rubric_id text; criterion_id text; application_id text;
  owner_assignment text; panel_assignment text; decision_id text; event_result jsonb; token text;
  ratings jsonb; approval_result record; already_checked boolean; applicant_view record;
begin
  if auth.role() <> 'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  if not exists(select 1 from rush.profiles where id=owner_id) or not exists(select 1 from rush.profiles where id=panel_id) or not exists(select 1 from rush.profiles where id=applicant_id) then raise exception 'test profiles missing'; end if;

  perform id from rush.rush_cycles where status in ('DRAFT','OPEN','IN_PROCESS','DECISION_LOCK') order by id for update;
  update rush.rush_cycles set status='ARCHIVED' where status in ('DRAFT','OPEN','IN_PROCESS','DECISION_LOCK');
  insert into rush.rush_cycles(name,status) values('SELF TEST '||gen_random_uuid(),'OPEN') returning id into v_cycle_id;
  insert into rush.memberships(user_id,cycle_id,role) values(owner_id,v_cycle_id,'OWNER'),(panel_id,v_cycle_id,'PANEL');
  perform set_config('request.jwt.claim.sub',applicant_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(applicant_id,'authenticated'),true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(applicant_id,'service_role'),true);
  application_id := rush.submit_application_self_test('Workflow Applicant'::text,('workflow-'||applicant_id||'@example.invalid')::text);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(applicant_id,'authenticated'),true);
  update rush.rush_cycles set status='IN_PROCESS' where id=v_cycle_id;
  insert into rush.rounds(cycle_id,kind,name,status,weight) values(v_cycle_id,'SELF_TEST','Self Test','PUBLISHED',100) returning id into round_id;
  insert into rush.rubrics(round_id,version,minimum_observed_criteria) values(round_id,1,1) returning id into rubric_id;
  insert into rush.rubric_criteria(rubric_id,key,name,description,weight,required,position) values(rubric_id,'criterion','Criterion','Test criterion',100,true,0) returning id into criterion_id;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(owner_id,'authenticated'),true);
  owner_assignment := rush.assign_evaluator(v_cycle_id,round_id,application_id,owner_id);
  panel_assignment := rush.assign_evaluator(v_cycle_id,round_id,application_id,panel_id);
  perform rush.set_round_status(round_id,'ACTIVE');
  ratings := jsonb_build_array(jsonb_build_object('criterionId',criterion_id,'score',4,'note','Observed evidence'));
  perform rush.acknowledge_round_calibration(round_id,rubric_id);
  perform * from rush.submit_evaluation(owner_assignment,ratings,'Owner evidence');
  perform set_config('request.jwt.claim.sub',panel_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(panel_id,'authenticated'),true);
  perform rush.acknowledge_round_calibration(round_id,rubric_id);
  perform * from rush.submit_evaluation(panel_assignment,ratings,'Panel evidence');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(owner_id,'authenticated'),true);
  perform rush.set_round_status(round_id,'FROZEN');
  perform rush.set_cycle_status(v_cycle_id,'DECISION_LOCK');
  decision_id := rush.create_decision(v_cycle_id,application_id,'OFFER','Self-test decision');
  select * into approval_result from rush.approve_decision(decision_id);
  if approval_result.locked then raise exception 'first approval locked decision'; end if;
  perform set_config('request.jwt.claim.sub',panel_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(panel_id,'authenticated'),true);
  select * into approval_result from rush.approve_decision(decision_id);
  if not approval_result.locked or approval_result.approvals <> 2 then raise exception 'two-person approval failed'; end if;
  perform set_config('request.jwt.claim.sub',applicant_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(applicant_id,'authenticated'),true);
  select * into applicant_view from rush.applicant_dashboard();
  if applicant_view.released_outcome is not null then raise exception 'unreleased outcome leaked'; end if;
  if applicant_view.display_status is distinct from 'SUBMITTED' then raise exception 'unreleased display status changed'; end if;
  perform set_config('request.jwt.claim.sub',panel_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(panel_id,'authenticated'),true);
  perform rush.release_decision(decision_id);
  perform set_config('request.jwt.claim.sub',applicant_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(applicant_id,'authenticated'),true);
  select * into applicant_view from rush.applicant_dashboard();
  if applicant_view.released_outcome is distinct from 'OFFER' then raise exception 'released outcome unavailable'; end if;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(owner_id,'authenticated'),true);
  event_result := rush.create_event(v_cycle_id,'Self Test Event',now(),now()-interval '1 minute',now()+interval '1 minute');
  token := event_result->>'checkinToken';
  perform set_config('request.jwt.claim.sub',applicant_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(applicant_id,'authenticated'),true);
  already_checked := rush.check_in(token);
  if already_checked then raise exception 'first check-in reported duplicate'; end if;
  if not rush.check_in(token) then raise exception 'duplicate check-in was not idempotent'; end if;
  perform set_config('request.jwt.claim.sub',panel_id::text,true);
  perform set_config('request.jwt.claims',rush.workflow_test_claims(panel_id,'authenticated'),true);
  perform rush.declare_conflict(application_id,'Self-test conflict after release');
  if not exists(select 1 from rush.audit_events ae where ae.cycle_id=v_cycle_id and ae.action='CONFLICT_DECLARED_AFTER_RELEASE') then raise exception 'post-release conflict audit missing'; end if;
  raise exception 'WORKFLOW_SELF_TEST_PASSED' using errcode='P0001';
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."verify_full_workflow"(uuid, uuid, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."verify_full_workflow"(uuid, uuid, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.verify_full_workflow(uuid, uuid, uuid) FROM authenticated;
