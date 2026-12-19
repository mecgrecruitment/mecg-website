begin;
set local search_path=extensions,public;
select extensions.plan(6);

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
-- Retired data remains available for archival and maintenance workflows.
select extensions.has_table('rush', 'member_tool_records', 'historical member-tool records are kept');
select extensions.has_table('rush', 'member_tool_reviewers', 'historical review grants are kept');
select extensions.has_table('rush', 'staffing_availability', 'historical staffing records are kept');
select extensions.ok(not exists (
  select 1 from unnest(array['anon', 'authenticated']) as roles(name)
  cross join unnest(array['rush.member_tool_records', 'rush.member_tool_reviewers', 'rush.staffing_availability']) as relations(name)
  where has_table_privilege(roles.name, relations.name, 'SELECT, INSERT, UPDATE, DELETE')
), 'public API roles cannot access the retired tables directly');
select extensions.ok(
  has_function_privilege('authenticated', 'rush.export_cycle_records(text,text)', 'EXECUTE'),
  'authenticated actors can still reach the role-checked historical export');

select * from extensions.finish();
rollback;
