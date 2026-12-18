begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(99);

-- ----------------------------------------------------------------- fixtures
-- Named people. Prefix cc is the parity grid, bb the scenario cast.
insert into auth.users(id, email, raw_user_meta_data) values
  ('bb000000-0000-4000-8000-000000000001', 'b-owner@example.invalid', '{"display_name":"Budget owner"}'::jsonb),
  ('bb000000-0000-4000-8000-000000000002', 'b-board@example.invalid', '{"display_name":"Budget board"}'::jsonb),
  ('bb000000-0000-4000-8000-000000000003', 'b-board2@example.invalid', '{"display_name":"Budget board two"}'::jsonb),
  ('bb000000-0000-4000-8000-000000000004', 'b-member@example.invalid', '{"display_name":"Budget member"}'::jsonb),
  ('bb000000-0000-4000-8000-000000000005', 'b-panel@example.invalid', '{"display_name":"Budget panel only"}'::jsonb),
  ('bb000000-0000-4000-8000-000000000006', 'b-outsider@example.invalid', '{"display_name":"Budget outsider"}'::jsonb),
  ('bb000000-0000-4000-8000-000000000007', 'b-granted@example.invalid', '{"display_name":"Budget granted"}'::jsonb),
  ('bb000000-0000-4000-8000-000000000008', 'b-stale@example.invalid', '{"display_name":"Budget stale backfill"}'::jsonb),
  ('bb000000-0000-4000-8000-000000000009', 'b-member2@example.invalid', '{"display_name":"Budget member two"}'::jsonb);

-- Parity grid: every member role x cycle status x membership active x profile active.
create temp table combo as
select row_number() over (order by r, c.cyc, act, pact)::int as n, r as role, c.cyc, act as membership_active, pact as profile_active
from unnest(enum_range(null::rush.member_role)) r
cross join (values ('bb000000-0000-4000-8000-000000000011'), ('bb000000-0000-4000-8000-000000000012')) c(cyc)
cross join (values (true), (false)) a(act)
cross join (values (true), (false)) q(pact);
grant all on combo to public;
insert into auth.users(id, email, raw_user_meta_data)
select ('cc000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'c' || n || '@example.invalid', '{"display_name":"Grid"}'::jsonb from combo;

insert into rush.auth_identities(issuer, subject, app_user_id)
  select 'http://127.0.0.1:54321/auth/v1', id::text, id from rush.profiles
  where id::text like 'bb000000-%' or id::text like 'cc000000-%'
  on conflict (issuer, subject) do nothing;

update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values
  ('bb000000-0000-4000-8000-000000000011', 'Budget open cycle', 'OPEN'),
  ('bb000000-0000-4000-8000-000000000012', 'Budget closed cycle', 'CLOSED');
insert into rush.memberships(user_id, cycle_id, role, active) values
  ('bb000000-0000-4000-8000-000000000001', 'bb000000-0000-4000-8000-000000000011', 'OWNER', true),
  ('bb000000-0000-4000-8000-000000000002', 'bb000000-0000-4000-8000-000000000011', 'BOARD', true),
  ('bb000000-0000-4000-8000-000000000003', 'bb000000-0000-4000-8000-000000000012', 'BOARD', true),
  ('bb000000-0000-4000-8000-000000000004', 'bb000000-0000-4000-8000-000000000011', 'MEMBER', true),
  ('bb000000-0000-4000-8000-000000000005', 'bb000000-0000-4000-8000-000000000011', 'PANEL', true),
  ('bb000000-0000-4000-8000-000000000009', 'bb000000-0000-4000-8000-000000000011', 'MEMBER', true),
  ('bb000000-0000-4000-8000-000000000002', 'bb000000-0000-4000-8000-000000000012', 'BOARD', true);
insert into rush.memberships(user_id, cycle_id, role, active, revoked_at)
select ('cc000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, cyc, role, membership_active,
       case when membership_active then null else now() end
from combo;
update rush.profiles set active = false
where id in (select ('cc000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid from combo where not profile_active);

-- A person copied into org_roles by the backfill who later left the Board.
insert into rush.memberships(user_id, cycle_id, role, active, revoked_at) values
  ('bb000000-0000-4000-8000-000000000008', 'bb000000-0000-4000-8000-000000000011', 'BOARD', false, now());
insert into rush.org_roles(person_id, role, term_start, source) values
  ('bb000000-0000-4000-8000-000000000008', 'BOARD', current_date - 30, 'MEMBERSHIP_BACKFILL');

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('iss', 'http://127.0.0.1:54321/auth/v1', 'sub', uid::text, 'role', 'authenticated')::text, true);
end;
$$;
-- Runs a statement and returns {sqlstate, message, detail}, or null when it succeeds.
create function pg_temp.err(q text) returns text[] language plpgsql as $$
declare s text; m text; d text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, m = message_text, d = pg_exception_detail;
  return array[s, m, d];
end;
$$;
create function pg_temp.form(p_title text default 'SECRET-TITLE pizza', p_cents integer default 8450, p_receipt text default '')
returns jsonb language sql immutable as $$
  select jsonb_build_object('kind', 'REIMBURSEMENT', 'title', p_title, 'category', 'EVENTS', 'amountCents', p_cents,
    'spentOn', '2026-11-10', 'receiptUrl', p_receipt, 'notes', 'SECRET-NOTES paid on my card');
$$;
create temp table reqs(name text primary key, id uuid);
grant all on reqs to public;

-- ------------------------------------------------------------ schema shape
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'rush.org_roles'::regclass),
  'org_roles has row level security enabled and forced'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'rush.org_roles', 'INSERT')
    and not has_table_privilege('authenticated', 'rush.org_roles', 'UPDATE')
    and not has_table_privilege('authenticated', 'rush.org_roles', 'DELETE')
    and not has_table_privilege('service_role', 'rush.org_roles', 'INSERT')
    and not has_table_privilege('anon', 'rush.org_roles', 'SELECT'),
  'org_roles can be written only through the Owner commands'
);
select extensions.is(
  (select count(*)::int from pg_proc p
   where p.pronamespace = 'rush'::regnamespace
     and p.proname in ('cmd_budget_submit', 'cmd_budget_act', 'cmd_org_role_grant', 'cmd_org_role_end', 'budget_apply_save',
                       'budget_apply_act', 'org_role_has')
     and p.prosecdef and p.proconfig @> array['search_path=""']
     and not has_function_privilege('anon', p.oid, 'EXECUTE')),
  7,
  'every new function is a hardened definer closed to anon'
);
select extensions.ok(
  has_function_privilege('authenticated', 'rush.cmd_budget_submit(uuid,integer,uuid,jsonb)', 'EXECUTE')
    and has_function_privilege('authenticated', 'rush.cmd_budget_act(uuid,integer,uuid,text,jsonb)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.budget_apply_save(uuid,text,uuid,integer,jsonb)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.budget_apply_act(uuid,text,uuid,integer,text,jsonb)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'rush.kernel_emit(uuid,text,text,text,text,jsonb,text,text)', 'EXECUTE'),
  'signed-in users reach the write logic only through the cmd functions'
);

-- ---------------------------------------------------- org role compat parity
create function pg_temp.old_is_board(uid uuid) returns boolean language sql stable as $$
  select exists (select 1 from rush.memberships m join rush.profiles p on p.id = m.user_id
    where m.user_id = uid and m.active and p.active and m.role in ('BOARD', 'OWNER'));
$$;
create function pg_temp.parity_mismatches() returns bigint language plpgsql as $$
declare bad bigint := 0; u uuid;
begin
  for u in select id from rush.profiles where id::text like 'cc000000-%' or id::text like 'bb000000-%' loop
    perform pg_temp.act_as(u);
    if rush.budget_is_board() is distinct from pg_temp.old_is_board(u) then bad := bad + 1; end if;
  end loop;
  return bad;
end;
$$;
select extensions.is((select count(*)::int from combo), 40, 'the parity grid covers 5 roles x 2 cycles x 2 membership states x 2 profile states');
select extensions.is(
  pg_temp.parity_mismatches(), 0::bigint,
  'budget_is_board() matches the pre-migration rule for every role, cycle, membership and profile state, including a stale backfilled row'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000008'); end $$;
select extensions.is(rush.budget_is_board(), false, 'a backfilled org_roles row does not outlive the membership it was copied from');
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000001'); end $$;
select extensions.is(rush.org_role_has(array['OWNER']), true, 'an active OWNER membership holds the OWNER org role (compat)');
select extensions.is(rush.org_role_has(array['BOARD']), false, 'an OWNER membership does not hold the BOARD org role unless asked as OWNER');
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000002'); end $$;
select extensions.is(rush.org_role_has(array['OWNER']), false, 'a BOARD membership is not an OWNER');
select extensions.is(rush.org_role_has(array['OFFICER']), false, 'compat never invents an OFFICER role');
select extensions.is(rush.org_role_has(array['BOARD', 'OWNER']), true, 'a BOARD membership holds an any-of check for Board or Owner');
select extensions.is(
  (select count(*)::int from (
     select m.user_id, m.role::text, min(m.created_at)::date
     from rush.memberships m
     where m.active and m.role in ('BOARD', 'OWNER') and m.user_id = 'bb000000-0000-4000-8000-000000000002'
     group by m.user_id, m.role) x),
  1,
  'the backfill statement yields one row per person and role even with seats in two cycles'
);

-- --------------------------------------------------------------- submit
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000004'); end $$;
insert into reqs select 'a', (rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000001', 0, null, pg_temp.form())->>'id')::uuid;
select extensions.is((select count(*)::int from rush.budget_requests), 1, 'a member submits a request');
select extensions.is(
  (select status || '/' || revision || '/' || amount_cents from rush.budget_requests where id = (select id from reqs where name = 'a')),
  'SUBMITTED/1/8450', 'the new request is SUBMITTED at revision 1'
);
select extensions.is(
  (select to_jsonb(r) - 'id' - 'createdAt' - 'updatedAt' from (select rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000001', 0, null, pg_temp.form('different title', 100)) as r) q),
  (select to_jsonb(r2) - 'id' - 'createdAt' - 'updatedAt' from (select rush.budget_request_json(b) as r2 from rush.budget_requests b where b.id = (select id from reqs where name = 'a')) q2),
  'replaying the same command id returns the first result, even with a different body'
);
select extensions.is((select count(*)::int from rush.budget_requests), 1, 'the replay did not create a second request');
select extensions.is(
  (select count(*)::int from rush.event_log where command_id = 'bc100000-0000-4000-8000-000000000001'), 1,
  'the replay did not write a second event'
);
select extensions.is(
  (select count(*)::int from rush.command_receipts where command_id = 'bc100000-0000-4000-8000-000000000001'), 1,
  'one receipt per command'
);
select extensions.is(
  (select event_type || '|' || command || '|' || aggregate_type || '|' || aggregate_id || '|' || coalesce(cycle_id, 'none') || '|' || actor_id
   from rush.event_log where command_id = 'bc100000-0000-4000-8000-000000000001'),
  'budget.request_submitted|budget.submit|budget_request|' || (select id from reqs where name = 'a') || '|none|bb000000-0000-4000-8000-000000000004',
  'the event records type, command, aggregate, no cycle and the session actor'
);
select extensions.is(
  (select data from rush.event_log where command_id = 'bc100000-0000-4000-8000-000000000001'),
  '{"kind":"REIMBURSEMENT","category":"EVENTS","amountCents":8450,"status":"SUBMITTED","hasReceipt":false,"revision":1}'::jsonb,
  'the event carries kind, category, amount, status, receipt flag and revision only'
);
select extensions.is(
  (select count(*)::int from rush.audit_events where action = 'BUDGET_REQUEST_SUBMITTED' and resource_id = (select id::text from reqs where name = 'a')), 1,
  'the legacy audit row is still written once'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000002', 0, null, '{"kind":"PURCHASE"}'::jsonb)$$))[1],
  '22023', 'a malformed form is refused with 22023'
);
select extensions.is(
  (select count(*)::int from rush.command_receipts where command_id = 'bc100000-0000-4000-8000-000000000002'), 0,
  'a refused command leaves no receipt, so a corrected retry can reuse the key'
);

do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000006'); end $$;
select extensions.throws_ok(
  $$select rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000003', 0, null, pg_temp.form())$$,
  '42501', 'Active membership required', 'someone with no membership cannot submit'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000005'); end $$;
select extensions.throws_ok(
  $$select rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000003', 0, null, pg_temp.form())$$,
  '42501', 'Active membership required', 'a panel-only account cannot submit'
);

-- ----------------------------------------------------------------- edits
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000004'); end $$;
select extensions.is(
  (rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000004', 1, (select id from reqs where name = 'a'), pg_temp.form('SECRET-TITLE pizza', 9000))->>'revision')::int,
  2, 'the requester edits their own request at the revision they opened'
);
select extensions.is(
  (select event_type || '|' || (data->>'revision') || '|' || (data->'changed')::text from rush.event_log where command_id = 'bc100000-0000-4000-8000-000000000004'),
  'budget.request_updated|2|["amountCents"]', 'an edit records which fields changed, not their values'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000005', 1, (select id from reqs where name = 'a'), pg_temp.form('x', 100))$$))[1],
  '40001', 'editing at a stale revision raises 40001'
);
select extensions.is(
  ((pg_temp.err($$select rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000005', 1, (select id from reqs where name = 'a'), pg_temp.form('x', 100))$$))[3]::jsonb) ->> 'revision',
  '2', 'the 40001 DETAIL is the current request as JSON'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000009'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000006', 2, (select id from reqs where name = 'a'), pg_temp.form('x', 100))$$))[1],
  'P0002', 'another member cannot edit or probe someone else''s request'
);

-- -------------------------------------------------------------- decisions
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000004'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000001', 2, (select id from reqs where name = 'a'), 'APPROVE', '{"note":""}'::jsonb)$$))[1],
  '42501', 'a plain member cannot approve'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000005'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000001', 2, (select id from reqs where name = 'a'), 'APPROVE', '{"note":""}'::jsonb)$$))[1],
  '42501', 'a panel-only account cannot approve'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000006'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000001', 2, (select id from reqs where name = 'a'), 'APPROVE', '{"note":""}'::jsonb)$$))[1],
  '42501', 'an outsider cannot approve'
);

-- A Board member's own request cannot be approved by them, but another Board member can.
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000002'); end $$;
insert into reqs select 'own', (rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000010', 0, null, pg_temp.form('Board own', 5000))->>'id')::uuid;
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000002', 1, (select id from reqs where name = 'own'), 'APPROVE', '{"note":""}'::jsonb)$$))[2],
  'Another board member has to act on your own request', 'a Board member cannot approve their own request'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000002', 1, (select id from reqs where name = 'own'), 'MARK_PAID', '{"paidOn":"2026-11-14","paymentNote":""}'::jsonb)$$))[1],
  '42501', 'nor mark it paid'
);
select extensions.is(
  (select count(*)::int from rush.event_log where command_id = 'bc200000-0000-4000-8000-000000000002'), 0,
  'a blocked self-approval writes no event'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000001'); end $$;
select extensions.is(
  (rush.cmd_budget_act('bc200000-0000-4000-8000-000000000003', 1, (select id from reqs where name = 'own'), 'APPROVE', '{"note":"ok"}'::jsonb)->>'status'),
  'APPROVED', 'the Owner can approve another Board member''s request'
);

-- The main request: stale approve, approve, lost-response retry, new-key conflict.
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000002'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000010', 1, (select id from reqs where name = 'a'), 'APPROVE', '{"note":"go"}'::jsonb)$$))[1],
  '40001', 'approving at a stale revision raises 40001'
);
select extensions.is(
  ((pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000010', 1, (select id from reqs where name = 'a'), 'APPROVE', '{"note":"go"}'::jsonb)$$))[3]::jsonb) ->> 'status',
  'SUBMITTED', 'the conflict snapshot shows the current status'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000011', 2, (select id from reqs where name = 'a'), 'DENY', '{"note":""}'::jsonb)$$))[1],
  '22023', 'denying needs a reason'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000011', 2, (select id from reqs where name = 'a'), 'ARCHIVE', '{}'::jsonb)$$))[1],
  '22023', 'an unknown action is refused'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000011', 2, (select id from reqs where name = 'a'), 'MARK_PAID', '{"paidOn":"2026-11-14","paymentNote":""}'::jsonb)$$))[2],
  'This request is submitted and cannot take that step.', 'a request cannot be marked paid before it is approved'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000011', 2, (select id from reqs where name = 'a'), 'MARK_PAID', '{"paidOn":"2026-11-14","paymentNote":""}'::jsonb)$$))[1],
  'P0001', 'the state rule is P0001 so the command route returns 422 with the message'
);
create temp table first_approve as
  select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000012', 2, (select id from reqs where name = 'a'), 'APPROVE', '{"note":"SECRET-DECISION go ahead"}'::jsonb) as result;
grant all on first_approve to public;
select extensions.is(
  (select result->>'status' || '/' || (result->>'revision') from first_approve), 'APPROVED/3',
  'the first approve moves the request to APPROVED at revision 3'
);
select extensions.is(
  rush.cmd_budget_act('bc200000-0000-4000-8000-000000000012', 2, (select id from reqs where name = 'a'), 'APPROVE', '{"note":"SECRET-DECISION go ahead"}'::jsonb),
  (select result from first_approve),
  'a retried approve after a lost response returns the original result, not a conflict'
);
select extensions.is(
  (select revision from rush.budget_requests where id = (select id from reqs where name = 'a')), 3,
  'the retry did not apply the approval again'
);
select extensions.is(
  (select count(*)::int from rush.event_log where command_id = 'bc200000-0000-4000-8000-000000000012'), 1,
  'the retry wrote no second event'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000013', 2, (select id from reqs where name = 'a'), 'APPROVE', '{"note":"SECRET-DECISION go ahead"}'::jsonb)$$))[1],
  '40001', 'the same step under a new command id is a real conflict, not a replay'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_submit('bc200000-0000-4000-8000-000000000012', 0, null, pg_temp.form())$$))[2],
  'command id already used for a different command', 'a command id cannot be reused for a different command'
);
select extensions.is(
  (select event_type || '|' || (data->>'fromStatus') || '|' || (data->>'status') from rush.event_log where command_id = 'bc200000-0000-4000-8000-000000000012'),
  'budget.request_approved|SUBMITTED|APPROVED', 'the approval event records the transition'
);

-- Edits after approval: receipt link only.
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000004'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000020', 3, (select id from reqs where name = 'a'), pg_temp.form('SECRET-TITLE pizza', 100))$$))[2],
  'This request is approved. Only its receipt link can change.', 'an approved request takes only a receipt link'
);
select extensions.is(
  (rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000021', 3, (select id from reqs where name = 'a'), pg_temp.form('SECRET-TITLE pizza', 9000, 'https://drive.example.invalid/r'))->>'revision')::int,
  4, 'a receipt link can be added after approval'
);
select extensions.is(
  (select data->>'hasReceipt' from rush.event_log where command_id = 'bc100000-0000-4000-8000-000000000021'), 'true',
  'the event notes a receipt exists but never carries the link'
);

-- Mark paid by a different Board member, then the request is closed.
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000003'); end $$;
select extensions.is(
  (rush.cmd_budget_act('bc200000-0000-4000-8000-000000000014', 4, (select id from reqs where name = 'a'), 'MARK_PAID', '{"paidOn":"2026-11-14","paymentNote":"SECRET-PAYMENT club venmo"}'::jsonb)->>'status'),
  'PAID', 'a Board member whose only seat is in a closed cycle can still mark paid (any cycle, as today)'
);
select extensions.is(
  (select event_type || '|' || (data->>'paidOn') from rush.event_log where command_id = 'bc200000-0000-4000-8000-000000000014'),
  'budget.request_paid|2026-11-14', 'the paid event records the date'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000004'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000015', 5, (select id from reqs where name = 'a'), 'WITHDRAW', '{}'::jsonb)$$))[2],
  'This request is paid and cannot take that step.', 'a paid request cannot be withdrawn'
);

-- Withdraw and deny.
insert into reqs select 'w', (rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000030', 0, null, pg_temp.form('Withdraw me', 700))->>'id')::uuid;
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000009'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.cmd_budget_act('bc200000-0000-4000-8000-000000000020', 1, (select id from reqs where name = 'w'), 'WITHDRAW', '{}'::jsonb)$$))[1],
  'P0002', 'only the requester can withdraw'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000004'); end $$;
select extensions.is(
  (rush.cmd_budget_act('bc200000-0000-4000-8000-000000000021', 1, (select id from reqs where name = 'w'), 'WITHDRAW', '{}'::jsonb)->>'status'),
  'WITHDRAWN', 'the requester withdraws'
);
select extensions.is(
  (select event_type from rush.event_log where command_id = 'bc200000-0000-4000-8000-000000000021'), 'budget.request_withdrawn',
  'withdrawing is a budget.request_withdrawn event'
);
insert into reqs select 'd', (rush.cmd_budget_submit('bc100000-0000-4000-8000-000000000031', 0, null, pg_temp.form('Deny me', 900))->>'id')::uuid;
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000002'); end $$;
select extensions.is(
  (rush.cmd_budget_act('bc200000-0000-4000-8000-000000000022', 1, (select id from reqs where name = 'd'), 'DENY', '{"note":"SECRET-DENIAL over budget"}'::jsonb)->>'status'),
  'DENIED', 'a Board member denies with a reason'
);
select extensions.is(
  (select event_type from rush.event_log where command_id = 'bc200000-0000-4000-8000-000000000022'), 'budget.request_denied',
  'denying is a budget.request_denied event'
);

-- ------------------------------------------------------- data minimization
select extensions.is(
  (select count(*)::int from rush.event_log where aggregate_type = 'budget_request' and data::text ~* 'SECRET|Board own|Withdraw me|Deny me|drive\.example'), 0,
  'no event carries a title, note, decision note, payment note or receipt link'
);
select extensions.is(
  (select count(*)::int from (
     select jsonb_object_keys(data) k from rush.event_log where aggregate_type = 'budget_request'
     except select unnest(array['kind', 'category', 'amountCents', 'status', 'hasReceipt', 'revision', 'changed', 'fromStatus', 'paidOn'])) x), 0,
  'event data uses only the allowed keys'
);
select extensions.is(
  (select count(*)::int from rush.event_log where aggregate_type = 'budget_request'), 11,
  'one event per applied command and none for replays or refusals'
);
select extensions.is(
  (select count(*)::int from rush.audit_events where resource = 'BudgetRequest'), 11,
  'every applied command also wrote exactly one legacy audit row'
);

-- ----------------------------------------------------------- event log reads
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000002'); end $$;
set local role authenticated;
select extensions.is(
  (select count(*)::int from rush.event_log where aggregate_type = 'budget_request'), 11,
  'a Board member reads org-level budget events'
);
set local role postgres;
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000004'); end $$;
set local role authenticated;
select extensions.is(
  (select count(*)::int from rush.event_log where aggregate_type = 'budget_request'), 0,
  'a plain member reads none'
);
set local role postgres;

-- ----------------------------------------------------------- legacy wrappers
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000004'); end $$;
insert into reqs select 'l', (rush.save_budget_request(null, 0, pg_temp.form('Legacy path', 1200))->>'id')::uuid;
select extensions.is(
  (select command || '|' || event_type from rush.event_log where aggregate_id = (select id::text from reqs where name = 'l')),
  'legacy.save_budget_request|budget.request_submitted', 'the old save RPC runs the same logic and tags its events as legacy'
);
select extensions.is(
  (select command_id from rush.event_log where aggregate_id = (select id::text from reqs where name = 'l')), null::uuid,
  'legacy calls carry no command id and keep no receipt'
);
select extensions.is(
  (pg_temp.err($$select rush.save_budget_request((select id from reqs where name = 'l'), 7, pg_temp.form('Legacy path', 1300))$$))[1],
  '55000', 'a stale revision through the old RPC is still 55000'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000002'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.act_on_budget_request((select id from reqs where name = 'l'), 7, 'APPROVE', '{"note":""}'::jsonb)$$))[1],
  '55000', 'a stale approve through the old RPC is still 55000'
);
select extensions.is(
  (rush.act_on_budget_request((select id from reqs where name = 'l'), 1, 'APPROVE', '{"note":""}'::jsonb)->>'status'), 'APPROVED',
  'the old act RPC still approves'
);
select extensions.is(
  (pg_temp.err($$select rush.act_on_budget_request((select id from reqs where name = 'l'), 2, 'DENY', '{"note":"late"}'::jsonb)$$))[1],
  '55000', 'a closed-state refusal through the old RPC is still 55000'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000004'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.act_on_budget_request((select id from reqs where name = 'l'), 2, 'APPROVE', '{"note":""}'::jsonb)$$))[1],
  '42501', 'the old act RPC still refuses a non-Board caller'
);

-- ------------------------------------------------------------- org role cmds
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000007'); end $$;
select extensions.is(rush.budget_is_board(), false, 'the person to be granted starts with no Board access');
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000002'); end $$;
select extensions.throws_ok(
  $$select rush.cmd_org_role_grant('bc300000-0000-4000-8000-000000000001', 'bb000000-0000-4000-8000-000000000007', 'BOARD')$$,
  '42501', 'Owner access required', 'a Board member cannot grant org roles'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000001'); end $$;
select extensions.is(
  (pg_temp.err($$select rush.cmd_org_role_grant('bc300000-0000-4000-8000-000000000002', 'bb000000-0000-4000-8000-000000000007', 'TREASURER')$$))[1],
  '22023', 'an unknown role is refused'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_org_role_grant('bc300000-0000-4000-8000-000000000002', gen_random_uuid(), 'BOARD')$$))[1],
  '22023', 'an unknown person is refused'
);
create temp table granted as
  select rush.cmd_org_role_grant('bc300000-0000-4000-8000-000000000003', 'bb000000-0000-4000-8000-000000000007', 'BOARD') as result;
grant all on granted to public;
select extensions.is((select result->>'role' from granted), 'BOARD', 'the Owner grants a Board org role');
select extensions.is(
  rush.cmd_org_role_grant('bc300000-0000-4000-8000-000000000003', 'bb000000-0000-4000-8000-000000000007', 'BOARD'),
  (select result from granted), 'a retried grant returns the first result'
);
select extensions.is((select count(*)::int from rush.org_roles where person_id = 'bb000000-0000-4000-8000-000000000007'), 1, 'the retry did not add a second row');
select extensions.is(
  (select event_type || '|' || data::text from rush.event_log where command_id = 'bc300000-0000-4000-8000-000000000003'),
  'org_role.granted|' || jsonb_build_object('role', 'BOARD', 'personId', 'bb000000-0000-4000-8000-000000000007',
    'termStart', current_date::text, 'termEnd', null)::text,
  'the grant is audited with person, role and term, and the actor is the Owner'
);
select extensions.is(
  (select actor_id from rush.event_log where command_id = 'bc300000-0000-4000-8000-000000000003'), 'bb000000-0000-4000-8000-000000000001'::uuid,
  'the audit event names the Owner as actor'
);
select extensions.is(
  (pg_temp.err($$select rush.cmd_org_role_grant('bc300000-0000-4000-8000-000000000004', 'bb000000-0000-4000-8000-000000000007', 'BOARD')$$))[1],
  'P0001', 'granting the same role from the same day twice is refused'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000007'); end $$;
select extensions.is(rush.budget_is_board(), true, 'an explicit grant gives Board access with no membership');
select extensions.is(rush.org_role_has(array['OWNER']), false, 'a Board grant is not an Owner grant');
select extensions.is(
  (pg_temp.err($$select rush.cmd_org_role_grant('bc300000-0000-4000-8000-000000000005', 'bb000000-0000-4000-8000-000000000007', 'OWNER')$$))[1],
  '42501', 'a granted Board member cannot grant roles'
);
-- A future term does not count yet; an ended one stops counting.
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000001'); end $$;
insert into rush.org_roles(person_id, role, term_start) values ('bb000000-0000-4000-8000-000000000006', 'BOARD', current_date + 7);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000006'); end $$;
select extensions.is(rush.budget_is_board(), false, 'a term that has not started grants nothing');
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000001'); end $$;
select extensions.is(
  (rush.cmd_org_role_end('bc300000-0000-4000-8000-000000000006', (select id from rush.org_roles where person_id = 'bb000000-0000-4000-8000-000000000007' and role = 'BOARD'))->>'termEnd'),
  current_date::text, 'the Owner ends the role today'
);
select extensions.is(
  (select event_type from rush.event_log where command_id = 'bc300000-0000-4000-8000-000000000006'), 'org_role.ended',
  'ending a role is audited'
);
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000007'); end $$;
select extensions.is(rush.budget_is_board(), true, 'a term ending today still counts today (end date is inclusive)');
update rush.org_roles set term_end = current_date - 1, term_start = current_date - 5 where person_id = 'bb000000-0000-4000-8000-000000000007';
select extensions.is(rush.budget_is_board(), false, 'a term that ended yesterday grants nothing');
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000002'); end $$;
select extensions.throws_ok(
  $$select rush.cmd_org_role_end('bc300000-0000-4000-8000-000000000007', (select id from rush.org_roles limit 1))$$,
  '42501', 'Owner access required', 'a Board member cannot end org roles'
);

-- org_roles reads
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000001'); end $$;
set local role authenticated;
select extensions.ok((select count(*) from rush.org_roles) >= 3, 'an Owner reads every org role row');
set local role postgres;
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000008'); end $$;
set local role authenticated;
select extensions.is((select count(*)::int from rush.org_roles), 1, 'anyone else reads only their own row');
set local role postgres;

-- --------------------------------------------------- the one-line switch
create or replace function rush.org_roles_use_membership_compat() returns boolean
language sql stable set search_path = '' as $$ select false $$;
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000002'); end $$;
select extensions.is(rush.budget_is_board(), false, 'with compat off, a Board membership alone no longer counts');
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000008'); end $$;
select extensions.is(rush.budget_is_board(), true, 'with compat off, a backfilled row counts (so review them before flipping)');
do $$ begin perform pg_temp.act_as('bb000000-0000-4000-8000-000000000001'); end $$;
select extensions.is(rush.budget_is_board(), false, 'with compat off, an Owner membership with no org role does not count either');

select * from extensions.finish();
rollback;
