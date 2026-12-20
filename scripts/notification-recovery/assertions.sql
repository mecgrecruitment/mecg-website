-- This row is a known rejection on the new schema. Existing multi-attempt
-- rows without a complete provider history are intentionally held.
do $$ begin
  assert (select uncertain_since is not null from rush.notification_outbox where id = 'manual-limit'), 'legacy multi-attempt hard stop';
end; $$;
update rush.notification_outbox set uncertain_since = null where id = 'manual-limit';
set role authenticated;
set test.actor = '00000000-0000-4000-8000-000000000001';
do $$
declare s jsonb;
begin
  s := rush.notification_delivery_summary('cycle');
  assert s->'worker' = 'null'::jsonb and (s->>'failed')::int = 2 and (s->>'due')::int = 4, s::text;
  assert s->>'oldestDueAt' is not null, s::text;
  assert not has_table_privilege(current_user, 'rush.notification_worker_state', 'select'), 'worker grants';
  assert not has_function_privilege(current_user, 'rush.claim_notification(text)', 'EXECUTE');
  assert not has_function_privilege(current_user, 'rush.claim_notification_attempt(text)', 'EXECUTE');
  assert not has_function_privilege(current_user, 'rush.begin_notification_run()', 'EXECUTE');
  assert not has_function_privilege('anon', 'rush.notification_delivery_summary(text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'rush.retry_notification(text,integer)', 'EXECUTE');
  begin perform rush.notification_delivery_summary('other'); assert false; exception when insufficient_privilege then null; end;
  begin perform rush.retry_notification('elsewhere',1); assert false; exception when insufficient_privilege then null; end;
  begin perform rush.retry_notification('active',5); assert false; exception when sqlstate '55000' then null; end;
  begin perform rush.retry_notification('manual-limit',8); assert false; exception when sqlstate '55000' then null; end;
  begin perform rush.retry_notification('rejection',0); assert false; exception when sqlstate '55000' then null; end;
  for i in 3..5 loop
    perform set_config('test.actor','00000000-0000-4000-8000-00000000000'||i,true);
    begin perform rush.notification_delivery_summary('cycle'); assert false; exception when insufficient_privilege then null; end;
    begin perform rush.retry_notification('rejection',1); assert false; exception when insufficient_privilege then null; end;
  end loop;
end;
$$;

reset role;
set role service_role;
set test.role = 'service_role';
do $$
declare batch jsonb; claim jsonb; run_id uuid;
begin
  batch := rush.begin_notification_run();
  run_id := (batch->>'runId')::uuid;
  assert (batch->>'held')::int = 2, batch::text;
  assert batch->'ids' = '["safe-reclaim","new"]'::jsonb, batch::text;
  assert rush.begin_notification_run() = '{"busy":true}'::jsonb;
  assert rush.claim_notification('interrupted') is null;
  assert rush.claim_notification('active') is null;
  assert rush.claim_notification('expired-key') is null;
  claim := rush.claim_notification('safe-reclaim');
  assert claim->>'idempotencyKey' = 'notification:safe-reclaim' and claim->>'attemptCount' = '2';
  begin perform rush.complete_notification('safe-reclaim', true, 'stale', null, false, 1);
    assert false; exception when sqlstate '55000' then null; end;
  assert rush.complete_notification('safe-reclaim', true, 'provider-id', null, false, 2) = 'SENT';
  assert rush.claim_notification('safe-reclaim') is null;
  assert rush.claim_notification('new')->>'templateKey' = 'APPLICATION_RECEIVED';
  assert rush.complete_notification('new', true, null, null, false, 1) = 'PENDING';
  assert not rush.finish_notification_run(gen_random_uuid(), true);
  assert rush.finish_notification_run(run_id, false);
  assert not rush.finish_notification_run(run_id, true);
end;
$$;

reset role;
set role authenticated;
set test.actor = '00000000-0000-4000-8000-000000000002';
do $$
declare s jsonb;
begin
  s := rush.notification_delivery_summary('cycle');
  assert s#>>'{worker,outcome}' = 'DEGRADED' and s#>>'{worker,lastSuccessAt}' is null, s::text;
  assert s->>'held' = '2' and s->>'failed' = '4' and s->>'sent' = '1' and s->>'due' = '0', s::text;
  assert s->>'oldestDueAt' is null, s::text;
  begin perform rush.retry_notification('interrupted',5); assert false; exception when sqlstate '55000' then null; end;
  begin perform rush.retry_notification('safe-reclaim',2); assert false; exception when sqlstate '55000' then null; end;
  perform rush.retry_notification('rejection',1);
  begin perform rush.retry_notification('rejection',1); assert false; exception when sqlstate '55000' then null; end;
end;
$$;
reset role;
do $$
begin
  assert (select count(*) = 1 from rush.audit_events where action = 'NOTIFICATION_RETRY_REQUESTED'
    and resource_id = 'rejection' and actor_id = '00000000-0000-4000-8000-000000000002');
  assert (select last_error_category = 'MISSING_RECEIPT' and uncertain_since is not null
    from rush.notification_outbox where id = 'new');
end;
$$;
update rush.notification_outbox set next_attempt_at = now() - interval '1 minute' where id = 'new';
insert into rush.notification_outbox(id,cycle_id,application_id,recipient,template_key,idempotency_key,
  decision_id,event_id,round_participation_id,evaluation_assignment_id)
select template,'cycle','application','synthetic@example.invalid',template,'test-key:'||template,
case when template='DECISION_RELEASED' then 'decision' end,'event','participation','assignment'
from unnest(array['DECISION_RELEASED','EVENT_CANCELLED','SPEED_DATING_INVITATION','EVALUATION_ASSIGNED']) template;
set role service_role;
do $$
declare run_id uuid; template text;
begin
  run_id := (rush.begin_notification_run()->>'runId')::uuid;
  assert rush.claim_notification('new')->>'attemptCount' = '2';
  assert rush.complete_notification('new',false,null,'HTTP_422',false,2) = 'FAILED';
  assert (select uncertain_since is not null from rush.notification_outbox where id = 'new');
  assert rush.claim_notification('rejection')->>'attemptCount' = '2';
  assert rush.complete_notification('rejection',true,'accepted',null,false,2) = 'SENT';
  foreach template in array array['DECISION_RELEASED','EVENT_CANCELLED','SPEED_DATING_INVITATION','EVALUATION_ASSIGNED'] loop
    assert rush.claim_notification(template)->>'templateKey' = template;
    assert rush.complete_notification(template,true,'verified-'||template,null,false,1) = 'SENT';
  end loop;
  assert rush.finish_notification_run(run_id, false);
  run_id := (rush.begin_notification_run()->>'runId')::uuid;
  assert rush.finish_notification_run(run_id,true);
end;
$$;
reset role;
set role authenticated;
do $$
declare s jsonb;
begin
  s := rush.notification_delivery_summary('cycle');
  assert s#>>'{worker,outcome}' = 'SUCCESS' and s#>>'{worker,lastSuccessAt}' is not null, s::text;
  assert s->>'held' = '3', s::text;
  begin perform rush.retry_notification('new',2); assert false; exception when sqlstate '55000' then null; end;
end;
$$;
reset role;
-- No unavailable, wrong-cycle, reassigned or unreleased source can leave
-- a hot loop in the queue or return a recipient to the worker.
insert into rush.decisions(id,application_id,outcome,status) values ('locked','application','OFFER','LOCKED');
insert into rush.notification_outbox(id,cycle_id,application_id,recipient,template_key,idempotency_key,
  decision_id,event_id,template_version,evaluation_assignment_id)
select k, case when k='wrong-cycle' then 'other' else 'cycle' end,'application',
  case when k='old-email' then 'old@example.invalid' else 'synthetic@example.invalid' end,
  template,'test-key:'||k,case when k='not-released' then 'locked' end,null,
  case when k='bad-version' then 2 else 1 end,case when k='recused' then 'assignment' end
from (values ('wrong-cycle','APPLICATION_RECEIVED'),('old-email','APPLICATION_RECEIVED'),
  ('bad-version','APPLICATION_RECEIVED'),('missing-event','EVENT_CANCELLED'),
  ('not-released','DECISION_RELEASED'),('recused','EVALUATION_ASSIGNED')) v(k,template);
update rush.evaluation_assignments set status = 'RECUSED' where id = 'assignment';
set role service_role;
do $$
declare k text;
begin
  foreach k in array array['wrong-cycle','old-email','bad-version','missing-event','not-released','recused'] loop
    assert rush.claim_notification_attempt(k) = jsonb_build_object('id',k,'status','FAILED','attempted',false), k;
    assert rush.claim_notification_attempt(k) is null, k;
    assert (select status='FAILED' and last_error_category='SOURCE_UNAVAILABLE' and attempt_count=1
      from rush.notification_outbox where id=k), k;
  end loop;
end;
$$;
reset role;
insert into rush.notification_outbox(id,cycle_id,application_id,recipient,template_key,idempotency_key)
values ('race','cycle','application','synthetic@example.invalid','APPLICATION_RECEIVED','notification:race');
