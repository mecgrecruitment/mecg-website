set role authenticated;
set test.actor = '00000000-0000-4000-8000-000000000001';
do $$
declare result jsonb;
begin
  assert not has_function_privilege('authenticated','rush.set_application_status(text,rush.application_status)','EXECUTE');
  assert not has_function_privilege('anon','rush.move_application_stage(text,text,rush.application_status,rush.application_status)','EXECUTE');
  begin perform rush.move_application_stage('cycle','other-cycle','SUBMITTED','ELIGIBLE');
    assert false; exception when no_data_found then null; end;
  begin perform rush.move_application_stage('other','other-cycle','SUBMITTED','ELIGIBLE');
    assert false; exception when insufficient_privilege then null; end;
  begin perform rush.move_application_stage('cycle','second','SUBMITTED','ELIGIBLE');
    assert false; exception when insufficient_privilege then null; end;
  begin perform rush.move_application_stage('cycle','application','SUBMITTED','INVITED');
    assert false; exception when invalid_parameter_value then null; end;
  begin perform rush.move_application_stage('cycle','application','SUBMITTED','FINAL_REVIEW');
    assert false; exception when sqlstate '55000' then null; end;

  result := rush.move_application_stage('cycle','application','SUBMITTED','NEEDS_INFO');
  assert result = '{"cycleId":"cycle","applicationId":"application","previousStatus":"SUBMITTED","status":"NEEDS_INFO"}'::jsonb;
  -- A stale request for ELIGIBLE would still be a valid transition from NEEDS_INFO.
  begin perform rush.move_application_stage('cycle','application','SUBMITTED','ELIGIBLE');
    assert false; exception when sqlstate '55000' then null; end;
  assert (select status = 'NEEDS_INFO' from rush.applications where id = 'application');
  perform rush.move_application_stage('cycle','invited','INVITED','GROUP_CASE');
end;
$$;
reset role;
do $$
begin
  assert (select count(*) = 1 from rush.round_participations
    where round_id = 'case' and application_id = 'invited' and rubric_id = 'case-rubric');
  assert (select count(*) = 1 from rush.audit_events
    where action = 'APPLICATION_STATUS_CHANGED' and resource_id = 'application');
end;
$$;
