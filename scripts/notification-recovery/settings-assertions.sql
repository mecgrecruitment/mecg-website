set role authenticated;
set test.actor = '00000000-0000-4000-8000-000000000001';
do $$
declare
  initial jsonb := rush.cycle_settings_snapshot('draft');
  current_setup jsonb;
  receipt jsonb;
  window_change jsonb := '{"action":"SET_CYCLE_WINDOW","opensAt":"2027-01-01T15:00:00Z","closesAt":"2027-01-21T03:00:00Z"}';
  question_change jsonb := '{"action":"SET_APPLICATION_QUESTIONS","questions":[{"key":"welcome","prompt":"Tell us about yourself","maxWords":200}]}';
  open_change jsonb := '{"action":"SET_CYCLE_STATUS","status":"OPEN"}';
begin
  assert not has_function_privilege('authenticated','rush.set_cycle_application_window(text,timestamptz,timestamptz)','execute');
  assert not has_function_privilege('authenticated','rush.set_application_questions(text,jsonb)','execute');
  assert not has_function_privilege('authenticated','rush.set_cycle_status(text,rush.cycle_status)','execute');
  assert not has_function_privilege('anon','rush.save_cycle_settings(text,text,jsonb)','execute');
  assert initial->>'cycleId' = 'draft' and initial->>'status' = 'DRAFT' and initial->'questions' = '[]'::jsonb;
  begin perform rush.cycle_settings_snapshot('other'); assert false; exception when insufficient_privilege then null; end;
  receipt := rush.save_cycle_settings('draft',initial->>'windowRevision',window_change);
  assert receipt->>'revision' <> initial->>'windowRevision' and receipt->>'status'='DRAFT';
  assert receipt->>'revision' = rush.cycle_settings_snapshot('draft')->>'windowRevision';
  begin perform rush.save_cycle_settings('draft',initial->>'windowRevision',window_change);
    assert false; exception when sqlstate '55000' then null; end;
  begin perform rush.save_cycle_settings('draft',initial->>'phaseRevision',open_change);
    assert false; exception when sqlstate '55000' then null; end;
  current_setup := rush.cycle_settings_snapshot('draft');
  -- Editing a date does not invalidate somebody else's question draft.
  receipt := rush.save_cycle_settings('draft',initial->>'questionsRevision',question_change);
  assert receipt->>'revision' <> initial->>'questionsRevision' and receipt->>'previousRevision' = initial->>'questionsRevision';
  begin perform rush.save_cycle_settings('draft',initial->>'questionsRevision',question_change);
    assert false; exception when sqlstate '55000' then null; end;
  begin perform rush.save_cycle_settings('draft',current_setup->>'phaseRevision',open_change);
    assert false; exception when sqlstate '55000' then null; end;
  current_setup := rush.cycle_settings_snapshot('draft');
  assert current_setup#>>'{questions,0,key}' = 'welcome';
  receipt := rush.save_cycle_settings('draft',current_setup->>'phaseRevision',open_change);
  assert receipt->>'status' = 'OPEN' and receipt->>'revision' = rush.cycle_settings_snapshot('draft')->>'phaseRevision';
  begin perform rush.save_cycle_settings('draft',current_setup->>'phaseRevision',open_change);
    assert false; exception when sqlstate '55000' then null; end;
  begin perform rush.save_cycle_settings('cycle',rush.cycle_settings_snapshot('cycle')->>'phaseRevision',
      '{"action":"SET_CYCLE_STATUS","status":"DECISION_LOCK"}');
    assert false; exception when sqlstate '55000' then assert sqlerrm='rounds remain open'; end;
end;
$$;
reset role;
do $$ begin
  assert (select draft_payload->'answers' = '{"welcome":"Kept"}'::jsonb from rush.applications where id='draft-application');
  assert (select count(*)=3 from rush.audit_events where resource_id='draft');
end; $$;
update rush.applications set status='SUBMITTED' where id='draft-application';
set role authenticated;
set test.actor = '00000000-0000-4000-8000-000000000001';
do $$ begin
  begin perform rush.save_cycle_settings('draft',rush.cycle_settings_snapshot('draft')->>'questionsRevision',
    '{"action":"SET_APPLICATION_QUESTIONS","questions":[]}');
    assert false; exception when sqlstate '55000' then assert sqlerrm = 'applications already submitted'; end;
end; $$;
reset role;
