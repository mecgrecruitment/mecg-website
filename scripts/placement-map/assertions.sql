\set ON_ERROR_STOP on
-- Runs after scripts/alumni-directory/bootstrap.sql, the alumni directory
-- migration and the placements migration.
-- 1 member, 2 board, 3 owner in another cycle, 4 panel only, 5 board with an inactive profile,
-- 7 alum whose membership ended, 8 another member, 9 signed in with no profile
insert into rush.profiles(id,display_name,active) values
 ('00000000-0000-4000-8000-000000000001','Morgan Member',true),('00000000-0000-4000-8000-000000000002','Bailey Board',true),
 ('00000000-0000-4000-8000-000000000003','Olivia Owner',true),('00000000-0000-4000-8000-000000000004','Pat Panel',true),
 ('00000000-0000-4000-8000-000000000005','Gone',false),('00000000-0000-4000-8000-000000000007','Alex Alum',true),
 ('00000000-0000-4000-8000-000000000008','Other Member',true);
insert into rush.memberships(cycle_id,user_id,role,active) values('test','00000000-0000-4000-8000-000000000001','MEMBER',true),
 ('test','00000000-0000-4000-8000-000000000002','BOARD',true),('other','00000000-0000-4000-8000-000000000003','OWNER',true),
 ('test','00000000-0000-4000-8000-000000000004','PANEL',true),('test','00000000-0000-4000-8000-000000000005','BOARD',true),
 ('old','00000000-0000-4000-8000-000000000007','MEMBER',false),('test','00000000-0000-4000-8000-000000000008','MEMBER',true);
-- Alumni listings: one with employer and city (on the map), one with no city (not on the map).
insert into rush.alumni_listings(profile_id,employer,job_title,location,grad_term,contact_email)
 values('00000000-0000-4000-8000-000000000007','Deloitte','Analyst','Chicago, IL','Winter 2025','alex@example.invalid'),
 ('00000000-0000-4000-8000-000000000003','Ford','','','','');
create function pg_temp.expect_error(command text,expected text) returns void language plpgsql as $$begin execute command; raise exception 'Expected error % from %',expected,command; exception when others then if sqlstate<>expected then raise;end if;end$$;
create function pg_temp.form(extra jsonb default '{}') returns jsonb language sql as $$select '{"kind":"INTERNSHIP","year":2026,"employer":"Ford","role":"Strategy intern","cityKey":"dearborn-mi","personName":""}'::jsonb || extra$$;
create function pg_temp.as_actor(n int) returns void language sql as $$select set_config('test.actor',format('00000000-0000-4000-8000-%s',lpad(n::text,12,'0')),false)$$;
grant execute on function pg_temp.form(jsonb), pg_temp.as_actor(int) to authenticated;
create temp table ids(name text, id uuid);
grant all on ids to authenticated;
set role authenticated;

-- No direct table or helper access.
select pg_temp.as_actor(2);
select pg_temp.expect_error($q$select * from rush.placements$q$,'42501');
select pg_temp.expect_error($q$select rush.placement_json(null::rush.placements)$q$,'42501');

-- Panel-only, inactive profile, ended membership and no profile cannot read or add.
do $$declare who int; begin
 foreach who in array array[4,5,7,9] loop
  perform pg_temp.as_actor(who);
  perform pg_temp.expect_error($q$select rush.placements_map()$q$,'42501');
  perform pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form())$q$,'42501');
 end loop; end$$;

-- A member sees an empty map plus the alumni listing that has both employer and city,
-- with only the map's fields (no contact email).
select pg_temp.as_actor(1);
do $$declare d jsonb := rush.placements_map(); begin
 if (d->>'canManageAll')::boolean or jsonb_array_length(d->'entries')<>0 or jsonb_array_length(d->'alumni')<>1
  or d->'alumni'->0->>'name'<>'Alex Alum' or d->'alumni'->0->>'location'<>'Chicago, IL' or d->'alumni'->0 ? 'contactEmail'
  then raise exception 'initial map wrong: %',d; end if; end$$;

-- Validation.
select pg_temp.expect_error($q$select rush.save_placement(null,-1,pg_temp.form())$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,1,pg_temp.form())$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,'[]')$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"extra":"x"}'))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form()-'role')$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"kind":"PART_TIME"}'))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"year":"2026"}'))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"year":2026.5}'))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"year":2014}'))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form(jsonb_build_object('year',extract(year from now())::int+3)))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"employer":""}'))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"employer":" Ford"}'))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form(jsonb_build_object('role',repeat('x',121))))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"cityKey":"Detroit, MI"}'))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"cityKey":""}'))$q$,'22023');
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"cityKey":"atlantis"}'))$q$,'22023');
-- A member cannot add someone else.
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form('{"personName":"Someone Else"}'))$q$,'42501');

-- A member adds two of their own; the name is their profile name.
insert into ids select 'mine', (rush.save_placement(null,0,pg_temp.form())->>'id')::uuid;
insert into ids select 'mine-2025', (rush.save_placement(null,0,pg_temp.form('{"year":2025,"employer":"Deloitte","cityKey":"chicago-il"}'))->>'id')::uuid;
do $$declare d jsonb := rush.placements_map(); e jsonb; begin
 if jsonb_array_length(d->'entries')<>2 then raise exception 'expected 2: %',d; end if;
 e := d->'entries'->0;
 if e->>'name'<>'Morgan Member' or not (e->>'isMine')::boolean or (e->>'isBoardEntry')::boolean or e->>'year'<>'2026' then raise exception 'own entry wrong: %',e; end if; end$$;

-- Edit: stale revision, unchanged save, real change.
select pg_temp.expect_error(format($q$select rush.save_placement(%L,2,pg_temp.form())$q$,(select id from ids where name='mine')),'55000');
do $$begin if (rush.save_placement((select id from ids where name='mine'),1,pg_temp.form())->>'revision')<>'1' then raise exception 'no-op save bumped revision'; end if; end$$;
do $$begin if (rush.save_placement((select id from ids where name='mine'),1,pg_temp.form('{"role":"Product intern"}'))->>'revision')<>'2' then raise exception 'edit did not bump'; end if; end$$;
-- An own row cannot be turned into a board entry.
select pg_temp.expect_error(format($q$select rush.save_placement(%L,2,pg_temp.form('{"personName":"X"}'))$q$,(select id from ids where name='mine')),'42501');

-- Another member and the board cannot edit or (for members) remove someone's own row.
select pg_temp.as_actor(8);
select pg_temp.expect_error(format($q$select rush.save_placement(%L,2,pg_temp.form())$q$,(select id from ids where name='mine')),'P0002');
select pg_temp.expect_error(format($q$select rush.remove_placement(%L)$q$,(select id from ids where name='mine')),'P0002');
select pg_temp.as_actor(2);
select pg_temp.expect_error(format($q$select rush.save_placement(%L,2,pg_temp.form())$q$,(select id from ids where name='mine')),'P0002');

-- The board adds a named entry; the owner in another cycle can edit it; members cannot.
do $$begin if not (rush.placements_map()->>'canManageAll')::boolean then raise exception 'board should manage all'; end if; end$$;
insert into ids select 'board', (rush.save_placement(null,0,pg_temp.form('{"kind":"FULL_TIME","year":2024,"employer":"BCG","role":"","cityKey":"new-york-ny","personName":"Jamie Past"}'))->>'id')::uuid;
select pg_temp.expect_error(format($q$select rush.save_placement(%L,1,pg_temp.form())$q$,(select id from ids where name='board')),'22023');
select pg_temp.as_actor(3);
do $$begin if (rush.save_placement((select id from ids where name='board'),1,pg_temp.form('{"kind":"FULL_TIME","year":2024,"employer":"BCG","role":"Associate","cityKey":"new-york-ny","personName":"Jamie Past"}'))->>'revision')<>'2' then raise exception 'owner edit failed'; end if; end$$;
select pg_temp.as_actor(1);
select pg_temp.expect_error(format($q$select rush.save_placement(%L,2,pg_temp.form('{"personName":"Jamie Past"}'))$q$,(select id from ids where name='board')),'42501');
select pg_temp.expect_error(format($q$select rush.save_placement(%L,2,pg_temp.form())$q$,(select id from ids where name='board')),'P0002');
select pg_temp.expect_error(format($q$select rush.remove_placement(%L)$q$,(select id from ids where name='board')),'P0002');
do $$declare e jsonb; begin
 select x into e from jsonb_array_elements(rush.placements_map()->'entries') x where x->>'id'=(select id::text from ids where name='board');
 if e->>'name'<>'Jamie Past' or not (e->>'isBoardEntry')::boolean or (e->>'isMine')::boolean then raise exception 'board entry wrong: %',e; end if; end$$;

-- Twelve-entry cap on own rows.
do $$begin for i in 1..10 loop perform rush.save_placement(null,0,pg_temp.form()); end loop; end$$;
select pg_temp.expect_error($q$select rush.save_placement(null,0,pg_temp.form())$q$,'22023');

-- An alum whose membership ended can still remove their own row, not others'.
reset role;
insert into rush.placements(profile_id,kind,year,employer,city_key) values('00000000-0000-4000-8000-000000000007','FULL_TIME',2025,'Deloitte','chicago-il');
insert into ids select 'alum', id from rush.placements where profile_id='00000000-0000-4000-8000-000000000007';
set role authenticated;
select pg_temp.as_actor(7);
select pg_temp.expect_error(format($q$select rush.remove_placement(%L)$q$,(select id from ids where name='mine-2025')),'P0002');
do $$begin if not rush.remove_placement((select id from ids where name='alum')) then raise exception 'alum remove failed'; end if; end$$;
select pg_temp.as_actor(9);
select pg_temp.expect_error($q$select rush.remove_placement(gen_random_uuid())$q$,'42501');

-- The board removes a member's own row and the board entry.
select pg_temp.as_actor(2);
do $$begin if not rush.remove_placement((select id from ids where name='mine-2025')) or not rush.remove_placement((select id from ids where name='board')) then raise exception 'board remove failed'; end if; end$$;
select pg_temp.expect_error(format($q$select rush.remove_placement(%L)$q$,(select id from ids where name='board')),'P0002');

-- Audit metadata never holds values.
reset role;
do $$declare bad int; begin
 select count(*) into bad from rush.audit_events where resource='Placement'
  and (exists(select 1 from jsonb_object_keys(metadata) k where k not in ('boardEntry','changed','revision','byOwner'))
   or metadata::text ~* 'ford|deloitte|bcg|jamie|intern|dearborn|chicago|new-york');
 if bad>0 then raise exception 'audit metadata leaks values'; end if;
 if (select count(*) from rush.audit_events where resource='Placement' and action='PLACEMENT_ADDED')<>13 then raise exception 'unexpected add count'; end if;
end$$;
-- Deleting a profile deletes their rows.
delete from rush.profiles where id='00000000-0000-4000-8000-000000000001';
do $$begin if exists(select 1 from rush.placements where profile_id='00000000-0000-4000-8000-000000000001') then raise exception 'cascade failed'; end if; end$$;
select 'placements map assertions passed' as result;
