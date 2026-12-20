set role authenticated;
set test.actor = '00000000-0000-4000-8000-000000000001';
do $$
declare snapshot jsonb := rush.round_close_summary('round');
begin
  assert not has_function_privilege(current_user, 'rush.set_round_status(text,rush.round_status)','EXECUTE');
  assert not has_function_privilege('anon','rush.set_reviewed_round_status(text,text,rush.round_status,rush.round_status,jsonb)','EXECUTE');
  assert snapshot->>'openAssignments' = '1' and snapshot->>'validEvaluations' = '0';
  begin perform rush.set_reviewed_round_status('cycle','other-round','ACTIVE','FROZEN',snapshot);
    assert false; exception when insufficient_privilege then null; end;
  begin perform rush.set_reviewed_round_status('cycle','round','ACTIVE','FROZEN');
    assert false; exception when invalid_parameter_value then null; end;
  begin perform rush.set_reviewed_round_status('cycle','round','ACTIVE','FROZEN',snapshot - 'applicantsReady');
    assert false; exception when sqlstate '55000' then null; end;
  begin perform rush.set_reviewed_round_status('cycle','screening','ACTIVE','FROZEN',snapshot);
    assert false; exception when sqlstate '55000' then null; end;
  perform set_config('test.review',snapshot::text,false);
end;
$$;
set test.actor = '00000000-0000-4000-8000-000000000003';
do $$ begin
  begin perform rush.set_reviewed_round_status('cycle','round','ACTIVE','FROZEN',current_setting('test.review')::jsonb);
    assert false; exception when insufficient_privilege then null; end;
end; $$;
reset role;
-- A submitted form after the first review invalidates the close request.
update rush.evaluation_assignments set status = 'SUBMITTED' where id='assignment';
update rush.evaluations set status = 'SUBMITTED' where id='observation';
set role authenticated;
set test.actor = '00000000-0000-4000-8000-000000000001';
do $$
declare snapshot jsonb; receipt jsonb;
begin
  begin perform rush.set_reviewed_round_status('cycle','round','ACTIVE','FROZEN',current_setting('test.review')::jsonb);
    assert false; exception when sqlstate '55000' then null; end;
  snapshot := rush.round_close_summary('round');
  assert snapshot->>'roundStatus' = 'ACTIVE' and snapshot->>'validEvaluations' = '1' and snapshot->>'applicantsIncomplete' = '1';
  receipt := rush.set_reviewed_round_status('cycle','round','ACTIVE','FROZEN',snapshot);
  assert receipt = '{"cycleId":"cycle","roundId":"round","previousStatus":"ACTIVE","status":"FROZEN"}'::jsonb;
  begin perform rush.set_reviewed_round_status('cycle','round','ACTIVE','FROZEN',snapshot);
    assert false; exception when sqlstate '55000' then null; end;
  perform rush.set_reviewed_round_status('cycle','round','FROZEN','FINALIZED');
  assert rush.round_close_summary('round')->>'roundStatus' = 'FINALIZED';
end;
$$;
reset role;
do $$ begin
  assert (select status='LOCKED' from rush.evaluations where id='observation');
  assert (select status='LOCKED' from rush.evaluation_assignments where id='assignment');
  assert (select count(*)=1 from rush.audit_events where resource_id='round'
    and action='ROUND_STATUS_CHANGED' and metadata->>'to'='FROZEN');
end; $$;
