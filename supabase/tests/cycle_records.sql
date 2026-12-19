begin;
set local search_path = extensions, public;
select extensions.plan(7);

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
-- 1 member, 2 board, 3 owner of 'test' (evidence reviewer), 4 owner of 'other' only, 5 owner with an inactive profile
insert into rush.rush_cycles(id,name,status) values('test','Fall 2026','IN_PROCESS'),('other','Winter 2027','CLOSED'),('old','Fall 2023','ARCHIVED');
insert into auth.users(id, email, raw_user_meta_data) values
  ('cd000000-0000-4000-8000-000000000001', 'cd-1@example.invalid', '{"display_name":"Member"}'),
  ('cd000000-0000-4000-8000-000000000002', 'cd-2@example.invalid', '{"display_name":"Board"}'),
  ('cd000000-0000-4000-8000-000000000003', 'cd-3@example.invalid', '{"display_name":"Owner"}'),
  ('cd000000-0000-4000-8000-000000000004', 'cd-4@example.invalid', '{"display_name":"Other owner"}'),
  ('cd000000-0000-4000-8000-000000000005', 'cd-5@example.invalid', '{"display_name":"Gone"}');
update rush.profiles set active = false where id in ('cd000000-0000-4000-8000-000000000005');
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles where id::text like 'cd000000-%'
on conflict (issuer, subject) do nothing;

insert into rush.memberships(cycle_id,user_id,role,active) values('test','cd000000-0000-4000-8000-000000000001','MEMBER',true),('test','cd000000-0000-4000-8000-000000000002','BOARD',true),
 ('old','cd000000-0000-4000-8000-000000000003','OWNER',true),('old','cd000000-0000-4000-8000-000000000004','OWNER',true),
 ('test','cd000000-0000-4000-8000-000000000003','OWNER',true),('other','cd000000-0000-4000-8000-000000000004','OWNER',true),('test','cd000000-0000-4000-8000-000000000005','OWNER',true);
insert into rush.member_tool_reviewers(cycle_id,kind,user_id) values('test','evidence','cd000000-0000-4000-8000-000000000003'),('test','pipeline','cd000000-0000-4000-8000-000000000002'),
 ('old','lab','cd000000-0000-4000-8000-000000000003');
insert into rush.member_tool_records(id,cycle_id,kind,owner_id,content) values
 ('cd000000-0000-4000-8000-0000000000a1','test','pipeline','cd000000-0000-4000-8000-000000000001','{"title":"Secret prospect"}'),
 ('cd000000-0000-4000-8000-0000000000a2','test','evidence','cd000000-0000-4000-8000-000000000001','{"title":"Client win"}'),
 ('cd000000-0000-4000-8000-0000000000a3','other','evidence','cd000000-0000-4000-8000-000000000001','{"title":"Other cycle"}'),
 ('cd000000-0000-4000-8000-0000000000a4','old','lab','cd000000-0000-4000-8000-000000000001','{"title":"Old demo"}');
-- 'old' was archived three years ago.
insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata,created_at) values
 (null,'old','CYCLE_STATUS_CHANGED','RushCycle','old','{"from":"CLOSED","to":"ARCHIVED"}',now()-interval '36 months'),
 (null,null,'SOMETHING_OLD','X','x','{}',now()-interval '30 months');
insert into rush.projects(id,slug,title,client_label,sort_order) values('p1','acme','Acme pricing','Acme',1);
insert into rush.project_members(project_id,user_id,role_label) values('p1','cd000000-0000-4000-8000-000000000001','Analyst');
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

set local role authenticated;

-- Direct table access and helpers are denied to every signed-in role.
do $$ begin perform pg_temp.act_as('cd000000-0000-4000-8000-000000000003'); end $$;
select pg_temp.expect_error($q$select * from rush.retention_policies$q$,'42501');
select pg_temp.expect_error($q$select rush.is_any_owner()$q$,'42501');
select pg_temp.expect_error($q$select rush.cycle_archived_at('old')$q$,'42501');
select pg_temp.expect_error($q$select rush.cycle_export_since_close('test')$q$,'42501');

-- Members, Board, another cycle's Owner and an inactive Owner cannot export or see the overview of 'test'.
do $$declare who text; begin
 foreach who in array array['cd000000-0000-4000-8000-000000000001','cd000000-0000-4000-8000-000000000002','cd000000-0000-4000-8000-000000000004','cd000000-0000-4000-8000-000000000005'] loop
  perform pg_temp.act_as(who);
  perform pg_temp.expect_error($q$select rush.cycle_records_overview('test')$q$,'42501');
  perform pg_temp.expect_error($q$select rush.export_cycle_records('test','all')$q$,'42501');
  if who <> 'cd000000-0000-4000-8000-000000000002' then
    perform pg_temp.expect_error($q$select rush.archive_cycle_records('test')$q$, '42501');
  end if;
 end loop; end$$;
-- Members, board and an inactive Owner cannot read or change retention.
do $$declare who text; begin
 foreach who in array array['cd000000-0000-4000-8000-000000000001','cd000000-0000-4000-8000-000000000002','cd000000-0000-4000-8000-000000000005'] loop
  perform pg_temp.act_as(who);
  perform pg_temp.expect_error($q$select rush.retention_report()$q$,'42501');
  perform pg_temp.expect_error($q$select rush.save_retention_policy('audit_events',12,1)$q$,'42501');
 end loop; end$$;

select extensions.pass('archive, export, and retention have distinct role checks');

-- Overview: counts per tool, full only where the Owner is a reviewer, no export yet.
do $$ begin perform pg_temp.act_as('cd000000-0000-4000-8000-000000000003'); end $$;
do $$declare o jsonb := rush.cycle_records_overview('test'); begin
 if o->'cycle'->>'status'<>'IN_PROCESS' or o->'cycle'->>'name'<>'Fall 2026' then raise exception 'cycle wrong %',o;end if;
 if o->'tools'<>'[{"kind":"pipeline","records":1,"full":false},{"kind":"evidence","records":1,"full":true},{"kind":"lab","records":0,"full":false}]'::jsonb then raise exception 'tools wrong %',o->'tools';end if;
 if (o->>'projects')::int<>1 or o->'lastExportAt'<>'null'::jsonb or o->'exportedSinceClose'<>'null'::jsonb then raise exception 'overview wrong %',o;end if;
end$$;

-- Archive refuses an open cycle.
select extensions.throws_ok($$select rush.archive_cycle_records('test')$$, 'P0001',
  'Cannot move a cycle from IN_PROCESS to ARCHIVED.', 'only a closed cycle can be archived');

-- Export: evidence (reviewer) is full; pipeline content is withheld; other cycles never appear; audit carries no content.
do $$declare e jsonb := rush.export_cycle_records('test','all'); r jsonb; a jsonb; begin
 if e->>'format'<>'mecg-cycle-records/1' or e->'fullContentTools'<>'["evidence"]'::jsonb then raise exception 'header wrong %',e;end if;
 if jsonb_array_length(e->'memberToolRecords')<>2 then raise exception 'record count %',e->'memberToolRecords';end if;
 select x into r from jsonb_array_elements(e->'memberToolRecords') x where x->>'kind'='pipeline';
 if (r->>'contentWithheld')::boolean is not true or r->'content'<>'null'::jsonb or r->'review'<>'null'::jsonb or r->>'ownerName'<>'Member' or r->>'verification'<>'Pending' then raise exception 'pipeline not withheld %',r;end if;
 select x into r from jsonb_array_elements(e->'memberToolRecords') x where x->>'kind'='evidence';
 if (r->>'contentWithheld')::boolean or r->'content'->>'title'<>'Client win' or r->'review'->>'sharing'<>'Restricted' then raise exception 'evidence not full %',r;end if;
 if e::text like '%Other cycle%' or e::text like '%Old demo%' or e::text like '%Secret prospect%' then raise exception 'leak %',e;end if;
 if e->'projects'->0->>'title'<>'Acme pricing' or e->'projectMembers'->0->>'name'<>'Member' or e->'projectMembers'->0->>'roleLabel'<>'Analyst' then raise exception 'projects wrong %',e;end if;
 if jsonb_array_length(e->'reviewerGrants')<>2 then raise exception 'grants wrong %',e->'reviewerGrants';end if;
 reset role;
 select metadata into a from rush.audit_events where action='CYCLE_RECORDS_EXPORTED' and cycle_id='test' and actor_id='cd000000-0000-4000-8000-000000000003';
 if a<>'{"memberToolRecords":2,"projects":1,"fullContentTools":["evidence"],"section":"all"}'::jsonb then raise exception 'audit wrong %',a;end if;
 set local role authenticated;
end$$;

select extensions.pass('historical exports separate visible records from reviewer-only content');

-- A retired Lab grant still governs historical export, including after revocation.
select pg_temp.expect_error($q$select rush.member_tool_workspace('old','lab')$q$,'42501');
do $$declare e jsonb:=rush.export_cycle_records('old','records'); begin
 if e->'memberToolRecords'->0->'content'->>'title' is distinct from 'Old demo' then raise exception 'Legacy grant did not preserve archive access'; end if;
end$$;
do $$ begin perform pg_temp.act_as('cd000000-0000-4000-8000-000000000004'); end $$;
select pg_temp.expect_error($q$select rush.set_member_tool_reviewer('old','lab','cd000000-0000-4000-8000-000000000004',true)$q$,'42501');
do $$declare e jsonb:=rush.export_cycle_records('old','records'); begin
 if e->'memberToolRecords'->0->'contentWithheld' is distinct from 'true'::jsonb or e->'memberToolRecords'->0->'content' is distinct from 'null'::jsonb then raise exception 'Owner leaked archived content'; end if;
end$$;
-- The retired reviewer RPC cannot change grants. Remove the historical grant as a maintenance fixture.
reset role;
delete from rush.member_tool_reviewers
where cycle_id = 'old' and kind = 'lab' and user_id = 'cd000000-0000-4000-8000-000000000003';
set local role authenticated;
do $$ begin perform pg_temp.act_as('cd000000-0000-4000-8000-000000000003'); end $$;
do $$declare e jsonb:=rush.export_cycle_records('old','records'); begin
 if e->'memberToolRecords'->0->'contentWithheld' is distinct from 'true'::jsonb or e->'memberToolRecords'->0->'content' is distinct from 'null'::jsonb then raise exception 'Revoked grant leaked archived content'; end if;
end$$;

select extensions.pass('retired reviewer grants still govern historical records');

-- Board can archive after close even if the only export preceded close.
reset role;
update rush.rush_cycles set status='CLOSED' where id='test';
insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata,created_at) values(null,'test','CYCLE_STATUS_CHANGED','RushCycle','test','{"from":"IN_PROCESS","to":"CLOSED"}',clock_timestamp());
set local role authenticated;
do $$ begin perform pg_temp.act_as('cd000000-0000-4000-8000-000000000003'); end $$;
do $$begin if rush.cycle_records_overview('test')->'exportedSinceClose'<>'null'::jsonb then raise exception 'stale export counted';end if;end$$;
select pg_temp.expect_error($q$select rush.export_cycle_records('test','secrets')$q$, '22023');
do $$ begin perform pg_temp.act_as('cd000000-0000-4000-8000-000000000002'); end $$;
do $$declare r jsonb := rush.archive_cycle_records('test'); begin
 if r<>'{"status":"ARCHIVED","changed":true}'::jsonb then raise exception 'archive wrong %',r;end if;
 if rush.archive_cycle_records('test')<>'{"status":"ARCHIVED","changed":false}'::jsonb then raise exception 'repeat archive not idempotent';end if;

end$$;
reset role;
do $$begin
 if (select status from rush.rush_cycles where id='test')<>'ARCHIVED' then raise exception 'not archived';end if;
 if (select count(*) from rush.audit_events where cycle_id='test' and action='CYCLE_STATUS_CHANGED' and metadata->>'to'='ARCHIVED' and metadata->>'via'='transition_cycle')<>1 then raise exception 'archive audit wrong';end if;
 if (select count(*) from rush.member_tool_records)<>4 then raise exception 'records were removed';end if;
end$$;
set local role authenticated;

select extensions.pass('Board archive is idempotent and preserves historical records');

-- Retention starts unset: no counts. Another cycle's Owner can configure it (organisation-wide).
do $$ begin perform pg_temp.act_as('cd000000-0000-4000-8000-000000000004'); end $$;
do $$declare r jsonb := rush.retention_report(); begin
 if (select count(*) from jsonb_array_elements(r->'categories') c where c->'keepMonths'='null'::jsonb and c->'eligible'='null'::jsonb and (c->>'revision')::int=1)<>2 then raise exception 'not unset %',r;end if;
end$$;
select pg_temp.expect_error($q$select rush.save_retention_policy('applicants',12,1)$q$,'22023');
select pg_temp.expect_error($q$select rush.save_retention_policy('audit_events',0,1)$q$,'22023');
select pg_temp.expect_error($q$select rush.save_retention_policy('audit_events',241,1)$q$,'22023');
select pg_temp.expect_error($q$select rush.save_retention_policy('audit_events',24,7)$q$,'40001');
do $$begin
 if rush.save_retention_policy('member_tool_records',24,1)<>'{"revision":2,"changed":true}'::jsonb then raise exception 'save failed';end if;
 if rush.save_retention_policy('member_tool_records',24,2)<>'{"revision":2,"changed":false}'::jsonb then raise exception 'no-op bumped revision';end if;
 if rush.save_retention_policy('audit_events',24,1)<>'{"revision":2,"changed":true}'::jsonb then raise exception 'save failed';end if;
end$$;
-- Dry run: 'old' (archived 36 months ago) is past 24 months; 'test' (archived now) is not. Audit: the 36- and 30-month-old events.
do $$declare r jsonb := rush.retention_report(); m jsonb; a jsonb; begin
 select c into m from jsonb_array_elements(r->'categories') c where c->>'category'='member_tool_records';
 select c into a from jsonb_array_elements(r->'categories') c where c->>'category'='audit_events';
 if (m->>'eligible')::int<>1 or jsonb_array_length(m->'byCycle')<>1 or m->'byCycle'->0->>'cycleId'<>'old' or (m->'byCycle'->0->>'records')::int<>1 then raise exception 'member tool dry run wrong %',m;end if;
 if r::text like '%Old demo%' then raise exception 'dry run leaked content';end if;
 if (a->>'eligible')::int<>2 or a->'byCycle'<>'null'::jsonb then raise exception 'audit dry run wrong %',a;end if;
end$$;
-- Clearing a period returns it to unset; the dry run deleted nothing.
select rush.save_retention_policy('audit_events',null,2) is not null;
reset role;
do $$begin
 if (select keep_months from rush.retention_policies where category='audit_events') is not null then raise exception 'not cleared';end if;
 if (select count(*) from rush.member_tool_records)<>4 or not exists(select 1 from rush.audit_events where action='SOMETHING_OLD') then raise exception 'dry run deleted data';end if;
 if (select count(*) from rush.audit_events where action='RETENTION_POLICY_CHANGED' and metadata ? 'keepMonths')<>3 then raise exception 'retention audit wrong';end if;
end$$;
select extensions.pass('retention policy changes and estimates are audited without deleting records');
set local role authenticated;
do $$ begin perform pg_temp.act_as('cd000000-0000-4000-8000-000000000004'); end $$;
select extensions.is(rush.archive_cycle_records('other'), '{"status":"ARCHIVED","changed":true}'::jsonb,
  'Owner can archive their own closed cycle without ever exporting it');
reset role;
select * from extensions.finish();
rollback;
