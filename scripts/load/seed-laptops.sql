-- Load-test fixture for scripts/load/hash-poll.mjs, applied on top of
-- scripts/rls-initplan/seed.sql in a LOCAL database only.
-- 1000 members of c_open with a sign-in identity each. A facilitator reviews
-- one Group Case applicant and opens only their ballot. Run psql in scratch
-- so the exported load-users.json stays outside the project.
\set ON_ERROR_STOP on
begin;
set local session_replication_role = origin;
insert into rush.profiles (id, display_name)
select ('00000000-0000-4000-c000-' || lpad(g::text, 12, '0'))::uuid, 'Laptop ' || g
from generate_series(1, 1000) g;

insert into rush.auth_identities (issuer, subject, app_user_id)
select 'https://load.invalid', ('00000000-0000-4000-c000-' || lpad(g::text, 12, '0')), ('00000000-0000-4000-c000-' || lpad(g::text, 12, '0'))::uuid
from generate_series(1, 1000) g;

insert into rush.memberships (id, user_id, cycle_id, role)
select 'load-mem-' || g, ('00000000-0000-4000-c000-' || lpad(g::text, 12, '0'))::uuid, 'c_open', 'MEMBER'
from generate_series(1, 1000) g;

update rush.applications set status = 'GROUP_CASE'
where id in (select id from rush.applications where cycle_id = 'c_open' and status not in ('DRAFT', 'WITHDRAWN') order by id limit 200);

select id as applicant_id from rush.applications
where cycle_id = 'c_open' and status = 'GROUP_CASE' order by id limit 1 \gset
select set_config('request.jwt.claims', claims, true) from harness.identities where label = 'owner_all';
set local role authenticated;
select rush.open_hash_stage('c_open', 'GROUP_CASE', 18);
select rush.set_hash_presenting('c_open', :'applicant_id');
select rush.open_hash_ballot('c_open', :'applicant_id', 'GROUP_CASE');
commit;

\copy (select json_agg(json_build_object('iss', 'https://load.invalid', 'sub', subject) order by subject) from rush.auth_identities where issuer = 'https://load.invalid') to 'load-users.json'
