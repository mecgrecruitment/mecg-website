\set ON_ERROR_STOP on

-- Use a fresh project after the retirement migration. The old fixture's
-- evidence stays intact, and a new token works without creating another draft.
insert into rush.projects(id,title) values('retired-tools-project','Feedback after retirement');
insert into rush.project_members(project_id,user_id)
values('retired-tools-project','00000000-0000-4000-8000-000000000001');
update rush.memberships set active=true where user_id='00000000-0000-4000-8000-000000000002';
select count(*) as evidence_count_before from rush.member_tool_records where kind='evidence' \gset

set role authenticated;
select set_config('test.actor','00000000-0000-4000-8000-000000000002',false);
select rush.set_project_lead('retired-tools-project',0,'00000000-0000-4000-8000-000000000001');
select rush.save_project_delivery('retired-tools-project',1,'{"status":"CLOSED","milestones":[],"risks":[],"lastContactOn":"","lastContactNote":""}');
select rush.create_client_feedback_link('retired-tools-project','test')->>'token' as retirement_token \gset

reset role;
set role anon;
select rush.submit_client_feedback(:'retirement_token','{"satisfaction":4,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}');
reset role;

create function pg_temp.assert_retirement(ok boolean,message text) returns void
language plpgsql as $$begin if ok is not true then raise exception '%',message; end if; end$$;
select pg_temp.assert_retirement(
  (select count(*) from rush.member_tool_records where kind='evidence') = :evidence_count_before,
  'Retirement changed historical evidence or created a new draft'
);
select pg_temp.assert_retirement(
  (select satisfaction=4 and submitted_at is not null and token_digest is null and evidence_record_id is null
   from rush.client_feedback where project_id='retired-tools-project'),
  'Feedback was not saved independently of evidence'
);
select 'post-retirement close-out assertions passed' as result;
