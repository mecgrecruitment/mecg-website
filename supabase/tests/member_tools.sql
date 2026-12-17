begin;
set local search_path=extensions,public;
select extensions.plan(1);

-- Retired app features cannot be reached directly with API credentials.
do $$
declare
  signature text;
begin
  foreach signature in array array[
    'rush.member_tool_workspace(text,text)',
    'rush.save_member_tool(text,text,uuid,integer,jsonb)',
    'rush.review_member_tool(text,text,uuid,integer,jsonb)',
    'rush.set_member_tool_reviewer(text,text,uuid,boolean)',
    'rush.pipeline_rollup(text)',
    'rush.my_staffing_availability(text)',
    'rush.save_my_staffing_availability(text,integer,integer,jsonb,jsonb,text)',
    'rush.staffing_plan(text)'
  ] loop
    if has_function_privilege('authenticated', signature, 'EXECUTE')
      or has_function_privilege('anon', signature, 'EXECUTE') then
      raise exception 'Retired RPC still accessible: %', signature;
    end if;
  end loop;

  if not has_function_privilege('anon', 'rush.submit_client_feedback(text,jsonb)', 'EXECUTE') then
    raise exception 'Signed-out clients lost access to submit feedback';
  end if;
end;
$$;

select extensions.pass('Retired RPC grants and public feedback submission');
select * from extensions.finish();
rollback;
