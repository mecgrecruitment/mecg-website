set role authenticated;
set test.actor = '00000000-0000-4000-8000-000000000001';
do $$
declare
  request_id uuid := gen_random_uuid();
  outcome jsonb;
  batch jsonb := '[{"id":"application","recipient":"test@example.invalid","accepted":true}]';
begin
  assert not has_function_privilege('anon','rush.claim_message_send(text,uuid,integer)','EXECUTE');
  begin perform rush.claim_message_send('other',request_id,1); assert false; exception when insufficient_privilege then null; end;
  begin perform rush.claim_message_send('cycle',request_id,301); assert false; exception when invalid_parameter_value then null; end;
  assert rush.claim_message_send('cycle',request_id,2);
  assert not rush.claim_message_send('cycle',request_id,2);
  begin perform rush.record_message_batch('cycle',request_id,0,'Test',batch || batch); assert false; exception when invalid_parameter_value then null; end;
  begin
    perform rush.record_message_batch('cycle',request_id,0,'Test',
      batch || '[{"id":"other-cycle","recipient":"other@example.invalid","accepted":true}]'::jsonb);
    assert false;
  exception when invalid_parameter_value then null; end;
  outcome := rush.record_message_batch('cycle',request_id,0,'Test',batch);
  assert outcome = '{"cycleId":"cycle","total":2,"recorded":1,"accepted":1}'::jsonb, outcome::text;
  begin perform rush.record_message_batch('cycle',request_id,0,'Test',batch); assert false; exception when sqlstate '55000' then null; end;
  perform set_config('test.actor','00000000-0000-4000-8000-000000000002',true);
  begin perform rush.record_message_batch('cycle',request_id,1,'Test',batch); assert false; exception when sqlstate '55000' then null; end;
  perform set_config('test.actor','00000000-0000-4000-8000-000000000001',true);
  outcome := rush.record_message_batch('cycle',request_id,1,'Test',
    '[{"id":"second","recipient":"second@example.invalid","accepted":false}]');
  assert outcome = '{"cycleId":"cycle","total":2,"recorded":2,"accepted":1}'::jsonb, outcome::text;
  assert (select count(*)=2 and count(*) filter(where delivered) = 1 from rush.messages);
end;
$$;
