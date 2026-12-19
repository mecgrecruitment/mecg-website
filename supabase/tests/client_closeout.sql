begin;
set local search_path = extensions, public;
select extensions.plan(3);

insert into rush.rush_cycles(id, name, status) values
  ('test', 'client-closeout test', 'CLOSED'),
  ('other', 'client-closeout other', 'CLOSED');
-- 1 lead, 2 board, 3 member not on the project, 4 owner of another cycle, 5 evidence reviewer
insert into auth.users(id, email, raw_user_meta_data) values
  ('aa500000-0000-4000-8000-000000000001', '01-client-closeout@example.invalid', '{"display_name":"Lead"}'),
  ('aa500000-0000-4000-8000-000000000002', '02-client-closeout@example.invalid', '{"display_name":"Board"}'),
  ('aa500000-0000-4000-8000-000000000003', '03-client-closeout@example.invalid', '{"display_name":"Outsider"}'),
  ('aa500000-0000-4000-8000-000000000004', '04-client-closeout@example.invalid', '{"display_name":"Owner"}'),
  ('aa500000-0000-4000-8000-000000000005', '05-client-closeout@example.invalid', '{"display_name":"Reviewer"}');
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'aa500000-%'
on conflict (issuer, subject) do nothing;
insert into rush.memberships(cycle_id,user_id,role) values('test','aa500000-0000-4000-8000-000000000001','MEMBER'),('test','aa500000-0000-4000-8000-000000000002','BOARD'),
 ('test','aa500000-0000-4000-8000-000000000003','MEMBER'),('other','aa500000-0000-4000-8000-000000000004','OWNER'),('test','aa500000-0000-4000-8000-000000000005','MEMBER'),
 ('other','aa500000-0000-4000-8000-000000000002','BOARD');
insert into rush.member_tool_records(id, cycle_id, kind, owner_id, content)
values ('aa500000-0000-4000-8000-0000000000a1', 'test', 'evidence', 'aa500000-0000-4000-8000-000000000001', '{"title":"Historical record"}');
insert into rush.member_tool_reviewers(cycle_id,kind,user_id) values('test','evidence','aa500000-0000-4000-8000-000000000005');
insert into rush.projects(id,slug,title,client_label,sort_order) values('p1','p1','Alpha pricing study','Synthetic Client',1),('p2','p2','Beta','',2);
insert into rush.project_members(project_id,user_id) values('p1','aa500000-0000-4000-8000-000000000001');
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$begin if ok is not true then raise exception '%',message;end if;end$$;
create function pg_temp.act_as(person text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', person, true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'iss', 'http://127.0.0.1:54321/auth/v1', 'sub', person, 'role', 'authenticated')::text, true);
end;
$$;

create function pg_temp.expect_error(command text, expected text) returns void language plpgsql as $$
begin
  execute command;
  raise exception 'Expected SQLSTATE % from %', expected, command;
exception when others then
  if sqlstate <> expected then raise; end if;
end;
$$;
create temp table feedback_tokens(label text primary key, token text not null);
grant select, insert on feedback_tokens to authenticated;
grant select on feedback_tokens to anon;
set local role authenticated;

-- Direct table access is denied.
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000002'); end $$;
select pg_temp.expect_error($q$select * from rush.client_feedback$q$,'42501');
select pg_temp.expect_error($q$select rush.client_feedback_json('p1')$q$,'42501');
do $$begin if rush.client_closeout_overview()<>'[]'::jsonb then raise exception 'overview not empty';end if;end$$;

-- A link needs a Closed project with a lead who is a member of the cycle.
select pg_temp.expect_error($q$select rush.create_client_feedback_link('p1','test')$q$,'22023');
select rush.set_project_lead('p1',0,'aa500000-0000-4000-8000-000000000001');
select rush.save_project_delivery('p1',1,'{"status":"ACTIVE","milestones":[],"risks":[],"lastContactOn":"","lastContactNote":""}');
select pg_temp.expect_error($q$select rush.create_client_feedback_link('p1','test')$q$,'22023');
select rush.save_project_delivery('p1',2,'{"status":"CLOSED","milestones":[],"risks":[],"lastContactOn":"","lastContactNote":""}');
-- The lead is not a member of 'other', so the draft would land out of their reach.
select pg_temp.expect_error($q$select rush.create_client_feedback_link('p1','other')$q$,'22023');
-- Board in a cycle where they are not board is refused.
select pg_temp.expect_error($q$select rush.create_client_feedback_link('p1','missing')$q$,'42501');

-- The lead cannot manage links; an owner of another cycle cannot use this cycle.
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000001'); end $$;
select pg_temp.expect_error($q$select rush.create_client_feedback_link('p1','test')$q$,'42501');
select pg_temp.expect_error($q$select rush.client_closeout_overview()$q$,'42501');
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000004'); end $$;
select pg_temp.expect_error($q$select rush.create_client_feedback_link('p1','test')$q$,'42501');

-- Board creates a link; a second link replaces the first.
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000002'); end $$;
insert into feedback_tokens select 'first_token', rush.create_client_feedback_link('p1','test')->>'token';
insert into feedback_tokens select 'token', rush.create_client_feedback_link('p1','test')->>'token';
do $$begin if rush.client_closeout_overview()->0->>'state'<>'ACTIVE' then raise exception 'link not active';end if;end$$;
reset role;
do $$begin if exists(select 1 from rush.client_feedback where token_digest !~ '^[0-9a-f]{64}$') then raise exception 'raw token stored';end if;end$$;
select pg_temp.assert(not exists(select 1 from rush.client_feedback where token_digest=(select token from feedback_tokens where label = 'token')),'raw token stored');

-- The client form works without signing in, and only with the current token.
set local role anon;
select pg_temp.expect_error($q$select rush.client_closeout_overview()$q$,'42501');
select pg_temp.expect_error($q$select rush.create_client_feedback_link('p1','test')$q$,'42501');
select pg_temp.assert(rush.client_feedback_form((select token from feedback_tokens where label = 'first_token')) is null,'replaced token still works');
select pg_temp.assert(rush.client_feedback_form((select token from feedback_tokens where label = 'token'))->>'projectTitle'='Alpha pricing study','form title wrong');
select pg_temp.assert(not (rush.client_feedback_form((select token from feedback_tokens where label = 'token')) ? 'leadName'),'form exposes team');
select pg_temp.assert(rush.client_feedback_form('not-a-token') is null,'bad token accepted');

-- Whitespace-only quote cannot carry a quote permission.
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":4,"wouldRehire":"YES","quote":"\n\t","attribution":"","quotePermission":true,"logoPermission":false,"permissionScope":"Website"}')$q$,(select token from feedback_tokens where label = 'token')),'22023');
-- Reopening the project makes the link inactive without using it up.
reset role; set local role authenticated;
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000002'); end $$;
select rush.save_project_delivery('p1',3,'{"status":"ACTIVE","milestones":[],"risks":[],"lastContactOn":"","lastContactNote":""}');
reset role; set local role anon;
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":4,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}')$q$,(select token from feedback_tokens where label = 'token')),'55000');
reset role; set local role authenticated;
select rush.save_project_delivery('p1',4,'{"status":"CLOSED","milestones":[],"risks":[],"lastContactOn":"","lastContactNote":""}');
-- A lead who leaves the cycle makes the link inactive too.
reset role;
update rush.memberships set active=false where user_id='aa500000-0000-4000-8000-000000000001';
set local role anon;
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":4,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}')$q$,(select token from feedback_tokens where label = 'token')),'55000');
reset role;
update rush.memberships set active=true where user_id='aa500000-0000-4000-8000-000000000001';
-- An unstaffed lead cannot receive a new or existing request, even while active in the cycle.
reset role;
delete from rush.project_members where project_id='p1' and user_id='aa500000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.expect_error($q$select rush.create_client_feedback_link('p1','test')$q$,'22023');
reset role; set local role anon;
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":4,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}')$q$,(select token from feedback_tokens where label = 'token')),'55000');
reset role;
insert into rush.project_members(project_id,user_id) values('p1','aa500000-0000-4000-8000-000000000001');
set local role anon;
-- Validation.
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":6,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}')$q$,(select token from feedback_tokens where label = 'token')),'22023');
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":4.5,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}')$q$,(select token from feedback_tokens where label = 'token')),'22023');
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":4,"wouldRehire":"SURE","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}')$q$,(select token from feedback_tokens where label = 'token')),'22023');
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":4,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":true,"logoPermission":false,"permissionScope":"Website"}')$q$,(select token from feedback_tokens where label = 'token')),'22023');
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":4,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":false,"logoPermission":true,"permissionScope":""}')$q$,(select token from feedback_tokens where label = 'token')),'22023');
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":4,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":"","leadId":"x"}')$q$,(select token from feedback_tokens where label = 'token')),'22023');
select pg_temp.expect_error($q$select rush.submit_client_feedback('0000000000000000000000000000000000000000000000000000000000000000','{"satisfaction":4,"wouldRehire":"YES","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}')$q$,'P0002');

-- A valid submission consumes the link and stores feedback on the project.
select rush.submit_client_feedback((select token from feedback_tokens where label = 'token'),'{"satisfaction":5,"wouldRehire":"YES","quote":"They found the margin leak in two weeks.","attribution":"Ops director","quotePermission":true,"logoPermission":false,"permissionScope":"MECG website and recruiting deck"}');
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":1,"wouldRehire":"NO","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}')$q$,(select token from feedback_tokens where label = 'token')),'P0002');
select pg_temp.assert(rush.client_feedback_form((select token from feedback_tokens where label = 'token')) is null,'used token still works');
reset role;
select extensions.ok(
  (select satisfaction = 5 and submitted_at is not null and token_digest is null and evidence_record_id is null
   from rush.client_feedback where project_id = 'p1'),
  'the one-time token is consumed, and feedback stays on the project without a new evidence draft');
select extensions.is(
  (select count(*) from rush.member_tool_records where cycle_id = 'test' and kind = 'evidence'),
  1::bigint, 'client feedback leaves historical evidence unchanged and creates no draft');
set local role authenticated;

-- Board sees the response; a received project cannot get another link.
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000002'); end $$;
do $$declare o jsonb := rush.client_closeout_overview()->0;begin
 if o->>'state'<>'RECEIVED' or (o->>'satisfaction')::int<>5 or o->>'wouldRehire'<>'YES' or o->>'evidenceCreated'<>'false' or o->>'quotePermission'<>'true' then raise exception 'overview wrong %',o;end if;end$$;
select pg_temp.expect_error($q$select rush.create_client_feedback_link('p1','test')$q$,'55000');
select pg_temp.expect_error($q$select rush.revoke_client_feedback_link('p1')$q$,'55000');
-- Revoke and expiry.
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000002'); end $$;
select rush.set_project_lead('p2',0,null);
reset role;
insert into rush.project_members(project_id,user_id) values('p2','aa500000-0000-4000-8000-000000000001');
set local role authenticated;
select rush.set_project_lead('p2',1,'aa500000-0000-4000-8000-000000000001');
select rush.save_project_delivery('p2',2,'{"status":"CLOSED","milestones":[],"risks":[],"lastContactOn":"","lastContactNote":""}');
insert into feedback_tokens select 'token2', rush.create_client_feedback_link('p2','test')->>'token';
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000004'); end $$;
select pg_temp.expect_error($q$select rush.revoke_client_feedback_link('p2')$q$,'42501');
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000002'); end $$;
select rush.revoke_client_feedback_link('p2');
do $$begin if rush.client_closeout_overview()->1->>'state'<>'REVOKED' then raise exception 'revoke state wrong';end if;end$$;
insert into feedback_tokens select 'token3', rush.create_client_feedback_link('p2','test')->>'token';
reset role;
update rush.client_feedback set expires_at=now()-interval '1 minute' where project_id='p2';
set local role anon;
select pg_temp.assert(rush.client_feedback_form((select token from feedback_tokens where label = 'token2')) is null and rush.client_feedback_form((select token from feedback_tokens where label = 'token3')) is null,'revoked or expired token works');
select pg_temp.expect_error(format($q$select rush.submit_client_feedback(%L,'{"satisfaction":3,"wouldRehire":"MAYBE","quote":"","attribution":"","quotePermission":false,"logoPermission":false,"permissionScope":""}')$q$,(select token from feedback_tokens where label = 'token3')),'P0002');
reset role;
set local role authenticated;
do $$ begin perform pg_temp.act_as('aa500000-0000-4000-8000-000000000002'); end $$;
do $$begin if rush.client_closeout_overview()->1->>'state'<>'EXPIRED' then raise exception 'expired state wrong';end if;end$$;

-- Audit metadata carries flags and IDs, never quote, scope or attribution text.
reset role;
do $$begin
 if (select count(*) from rush.audit_events where action like 'CLIENT_FEEDBACK_%')<>6 then raise exception 'audit count wrong %',(select count(*) from rush.audit_events where action like 'CLIENT_FEEDBACK_%');end if;
 if exists(select 1 from rush.audit_events where metadata::text ~ '(margin leak|Ops director|recruiting deck)') then raise exception 'audit leaked content';end if;
end$$;
-- Deactivated board loses access.
update rush.memberships set active=false where user_id='aa500000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.expect_error($q$select rush.client_closeout_overview()$q$,'42501');
reset role;
select extensions.pass('client close-out scenarios completed');
select * from extensions.finish();
rollback;
