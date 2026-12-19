-- Clean-slate step 3: port the Budget/reimbursement module onto the kernel and
-- introduce org-level roles.
--
-- 1. rush.org_roles + rush.org_role_has(): who holds an organisation-wide role.
-- 2. rush.cmd_budget_submit / rush.cmd_budget_act: kernel commands (replay,
--    authorization, revision check with a 40001 snapshot, write, event_log).
-- 3. The old RPCs (save_budget_request, act_on_budget_request) stay as thin
--    wrappers over the same core functions, so there is one implementation.
--
-- ------------------------------------------------------------------ BOARD DECISION
-- What "Board" means for org-level tools is OPEN (PROPOSAL section 7, question 1):
--   (a) any active BOARD/OWNER membership in any cycle (today's budget rule), or
--   (b) a term-based officer role held in rush.org_roles.
-- Until the Board decides, behavior is unchanged for everyone: rush.org_role_has()
-- honours (a) through the compat rule below, and ALSO honours explicit org_roles
-- rows an Owner grants on purpose (source = 'GRANT'). Rows backfilled from
-- memberships (source = 'MEMBERSHIP_BACKFILL') are deliberately inert while the
-- compat rule is on, because a backfilled row would otherwise outlive the
-- membership it was copied from and keep granting access after someone leaves the
-- Board. To adopt (b): review the backfilled rows (end or replace them with
-- rush.cmd_org_role_end / cmd_org_role_grant), then change ONE line, the body of
-- rush.org_roles_use_membership_compat(), from `select true` to `select false`.
-- To adopt (a) permanently, leave it as is.
-- ----------------------------------------------------------------------------------

-- ---------------------------------------------------------------- org roles

create table rush.org_roles (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references rush.profiles (id) on delete cascade,
  role text not null check (role in ('BOARD', 'OFFICER', 'OWNER')),
  term_start date not null default current_date,
  -- Inclusive. Null means the term is open-ended.
  term_end date check (term_end is null or term_end >= term_start),
  granted_by uuid references rush.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  source text not null default 'GRANT' check (source in ('GRANT', 'MEMBERSHIP_BACKFILL')),
  unique (person_id, role, term_start)
);
create index org_roles_person_idx on rush.org_roles (person_id);

alter table rush.org_roles enable row level security;
alter table rush.org_roles force row level security;
revoke all on table rush.org_roles from public, anon, authenticated, service_role;
grant select on table rush.org_roles to authenticated, service_role;
-- Writes happen only inside the cmd_org_role_* functions below.

-- Snapshot of today's active BOARD/OWNER memberships, one row per person and role.
insert into rush.org_roles (person_id, role, term_start, source)
select m.user_id, m.role::text, min(m.created_at)::date, 'MEMBERSHIP_BACKFILL'
from rush.memberships m
where m.active and m.role in ('BOARD', 'OWNER')
group by m.user_id, m.role
on conflict do nothing;

-- THE SWITCH. true = the current rule (any active BOARD/OWNER membership counts).
-- false = only org_roles rows count. Changing this one line is the whole change.
create function rush.org_roles_use_membership_compat()
returns boolean
language sql
stable
set search_path = ''
as $$ select true $$;

-- True when the signed-in actor (with an active profile) holds any of the roles.
create function rush.org_role_has(p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from rush.profiles p
    where p.id = rush.actor_id()
      and p.active
      and (
        -- Explicit, term-bounded role. Backfilled rows count only once compat is off.
        exists (
          select 1 from rush.org_roles o
          where o.person_id = p.id
            and o.role = any (p_roles)
            and o.term_start <= current_date
            and (o.term_end is null or o.term_end >= current_date)
            and (o.source = 'GRANT' or not rush.org_roles_use_membership_compat())
        )
        -- Compat: today's rule, an active BOARD/OWNER membership in any cycle.
        or (
          rush.org_roles_use_membership_compat()
          and exists (
            select 1 from rush.memberships m
            where m.user_id = p.id and m.active
              and m.role in ('BOARD', 'OWNER')
              and m.role::text = any (p_roles)
          )
        )
      )
  );
$$;

-- Strict "current Owner": the predicate for actions that change who holds org-wide
-- power (grant/end an org role) or that reach org-level queue items. Unlike
-- org_role_has's compat rule, it does NOT count an Owner membership in a CLOSED or
-- ARCHIVED cycle, so a former Owner cannot use a finished cycle to grant themselves
-- durable org access. True for an active profile that has either
--   * an explicit GRANT org role OWNER whose term covers today, or
--   * an active OWNER membership in a cycle that is not CLOSED or ARCHIVED.
-- The budget rule (org_role_has / budget_is_board) is unchanged; see the BOARD
-- DECISION note above and docs/features/budget-log.md.
create function rush.is_current_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from rush.profiles p
    where p.id = rush.actor_id()
      and p.active
      and (
        exists (
          select 1 from rush.org_roles o
          where o.person_id = p.id and o.role = 'OWNER' and o.source = 'GRANT'
            and o.term_start <= current_date
            and (o.term_end is null or o.term_end >= current_date)
        )
        or exists (
          select 1 from rush.memberships m
          join rush.rush_cycles c on c.id = m.cycle_id
          where m.user_id = p.id and m.active and m.role = 'OWNER'
            and c.status not in ('CLOSED', 'ARCHIVED')
        )
      )
  );
$$;

create policy org_roles_read on rush.org_roles for select to authenticated
using (person_id = rush.actor_id() or rush.org_role_has(array['OWNER']));

-- Org-level events (cycle_id null, such as budget) are readable by the Board.
create policy event_log_read_org_board on rush.event_log for select to authenticated
using (cycle_id is null and rush.org_role_has(array['BOARD', 'OWNER']));

-- budget_is_board() keeps its name and meaning; it now asks the org-role predicate.
create or replace function rush.budget_is_board() returns boolean
language sql stable security definer set search_path = '' as $$
  select rush.org_role_has(array['BOARD', 'OWNER']);
$$;

-- Owner-only management, audited through the kernel.
create function rush.cmd_org_role_grant(
  p_command_id uuid,
  p_person_id uuid,
  p_role text,
  p_term_start date default null,
  p_term_end date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'org_role.grant', rush.kernel_input_hash(jsonb_build_array(p_person_id, p_role, p_term_start, p_term_end)));
  v_actor uuid := rush.actor_id();
  v_start date := coalesce(p_term_start, current_date);
  v_row rush.org_roles%rowtype;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  if not rush.is_current_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('BOARD', 'OFFICER', 'OWNER') then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  if p_person_id is null or not exists (select 1 from rush.profiles p where p.id = p_person_id and p.active) then
    raise exception 'Person not found' using errcode = '22023';
  end if;
  if p_term_end is not null and p_term_end < v_start then
    raise exception 'The term cannot end before it starts' using errcode = '22023';
  end if;

  insert into rush.org_roles (person_id, role, term_start, term_end, granted_by)
  values (p_person_id, p_role, v_start, p_term_end, v_actor)
  on conflict (person_id, role, term_start) do nothing
  returning * into v_row;
  if not found then
    raise exception 'That person already has this role starting that day.' using errcode = 'P0001';
  end if;

  v_result := jsonb_build_object('id', v_row.id, 'personId', v_row.person_id, 'role', v_row.role,
    'termStart', v_row.term_start::text, 'termEnd', v_row.term_end::text);
  perform rush.kernel_emit(p_command_id, 'org_role.grant', 'org_role', v_row.id::text, 'org_role.granted',
    jsonb_build_object('personId', v_row.person_id, 'role', v_row.role,
      'termStart', v_row.term_start::text, 'termEnd', v_row.term_end::text));
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

create function rush.cmd_org_role_end(p_command_id uuid, p_org_role_id uuid, p_term_end date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'org_role.end', rush.kernel_input_hash(jsonb_build_array(p_org_role_id, p_term_end)));
  v_old rush.org_roles%rowtype;
  v_end date := coalesce(p_term_end, current_date);
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  if not rush.is_current_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  select * into v_old from rush.org_roles where id = p_org_role_id for update;
  if not found then raise exception 'Role not found' using errcode = 'P0002'; end if;
  if v_end < v_old.term_start then
    raise exception 'The term cannot end before it starts' using errcode = '22023';
  end if;
  if v_old.term_end is not null and v_old.term_end <= v_end then
    raise exception 'That role already ends on or before that day.' using errcode = 'P0001';
  end if;
  -- The last current Owner grant cannot be ended: nobody could grant roles again.
  -- Serialize with other ends so two Owners cannot each end the other's grant.
  if v_old.role = 'OWNER' and v_old.source = 'GRANT' then
    perform pg_advisory_xact_lock(hashtextextended('org-role-owner-guard', 0));
    if not exists (
      select 1 from rush.org_roles o
      where o.id <> v_old.id and o.role = 'OWNER' and o.source = 'GRANT'
        and o.term_start <= v_end + 1
        and (o.term_end is null or o.term_end >= v_end + 1)
        and exists (select 1 from rush.profiles q where q.id = o.person_id and q.active)
    ) then
      raise exception 'This is the last current Owner grant. Grant another Owner first.' using errcode = 'P0001';
    end if;
  end if;
  update rush.org_roles set term_end = v_end where id = p_org_role_id;
  v_result := jsonb_build_object('id', v_old.id, 'personId', v_old.person_id, 'role', v_old.role,
    'termStart', v_old.term_start::text, 'termEnd', v_end::text);
  perform rush.kernel_emit(p_command_id, 'org_role.end', 'org_role', v_old.id::text, 'org_role.ended',
    jsonb_build_object('personId', v_old.person_id, 'role', v_old.role, 'termEnd', v_end::text,
      'previousTermEnd', v_old.term_end::text));
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$$;

-- ----------------------------------------------------------- budget: core logic
-- One implementation. p_command_id is null when a legacy RPC calls in (no receipt
-- is kept for those). Errors: 42501 not allowed, 40001 stale revision (DETAIL is
-- the current request as JSON), P0001 rule broken (message is safe to show),
-- P0002 not found, 22023 bad input.

create function rush.budget_apply_save(
  p_command_id uuid, p_command text, p_target_id uuid, p_expected_revision integer, p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := rush.actor_id();
  old rush.budget_requests%rowtype;
  r rush.budget_requests%rowtype;
  spent date;
  amount integer;
  changed text[] := '{}';
  v_data jsonb;
begin
  if not rush.budget_is_member() then raise exception 'Active membership required' using errcode = '42501'; end if;
  if p_expected_revision is null or p_expected_revision < 0 or (p_target_id is null and p_expected_revision <> 0)
     or (p_target_id is not null and p_expected_revision < 1) then
    raise exception 'Invalid revision' using errcode = '22023'; end if;
  if jsonb_typeof(p_payload) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_payload) k where k not in ('kind', 'title', 'category', 'amountCents', 'spentOn', 'receiptUrl', 'notes'))
     or (select count(*) from jsonb_object_keys(p_payload)) <> 7 then
    raise exception 'Invalid request form' using errcode = '22023'; end if;
  -- CASE keeps the cast behind the shape check; OR does not fix evaluation order.
  if (case when jsonb_typeof(p_payload->'amountCents') = 'number' and (p_payload->'amountCents')::text ~ '^[0-9]{1,7}$'
        then (p_payload->'amountCents')::text::integer not between 1 and 1000000 else true end) then
    raise exception 'Give an amount from $0.01 to $10,000.00' using errcode = '22023'; end if;
  amount := (p_payload->'amountCents')::text::integer;
  if jsonb_typeof(p_payload->'spentOn') = 'string' then
    if p_payload->>'spentOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Check the date' using errcode = '22023'; end if;
    begin spent := (p_payload->>'spentOn')::date;
    exception when others then raise exception 'Check the date' using errcode = '22023';
    end;
  elsif jsonb_typeof(p_payload->'spentOn') is distinct from 'null' then
    raise exception 'Check the date' using errcode = '22023';
  end if;
  if coalesce(p_payload->>'kind', '') not in ('REIMBURSEMENT', 'PURCHASE')
     or jsonb_typeof(p_payload->'title') is distinct from 'string' or char_length(p_payload->>'title') not between 1 and 200 or p_payload->>'title' ~ '^\s|\s$'
     or coalesce(p_payload->>'category', '') not in ('EVENTS', 'RECRUITMENT', 'CLIENT_WORK', 'MARKETING', 'OPERATIONS', 'OTHER')
     or jsonb_typeof(p_payload->'notes') is distinct from 'string' or char_length(p_payload->>'notes') > 2000 or p_payload->>'notes' ~ '^\s|\s$'
     or jsonb_typeof(p_payload->'receiptUrl') is distinct from 'string'
     or (p_payload->>'receiptUrl' <> '' and (char_length(p_payload->>'receiptUrl') > 500 or p_payload->>'receiptUrl' !~ '^https://[^[:space:]]+$')) then
    raise exception 'Check the request fields' using errcode = '22023'; end if;
  if p_payload->>'kind' = 'REIMBURSEMENT' and spent is null then
    raise exception 'Give the date you spent the money' using errcode = '22023'; end if;

  if p_target_id is null then
    insert into rush.budget_requests (requester_id, kind, title, category, amount_cents, spent_on, receipt_url, notes, updated_by)
    values (actor, p_payload->>'kind', p_payload->>'title', p_payload->>'category', amount, spent, p_payload->>'receiptUrl', p_payload->>'notes', actor)
    returning * into r;
    v_data := jsonb_build_object('kind', r.kind, 'category', r.category, 'amountCents', r.amount_cents, 'status', r.status,
      'hasReceipt', r.receipt_url <> '', 'revision', r.revision);
    -- Legacy audit trail kept until audit_events is retired.
    insert into rush.audit_events (actor_id, action, resource, resource_id, metadata)
    values (actor, 'BUDGET_REQUEST_SUBMITTED', 'BudgetRequest', r.id::text, v_data);
    perform rush.kernel_emit(p_command_id, p_command, 'budget_request', r.id::text, 'budget.request_submitted', v_data);
    return rush.budget_request_json(r);
  end if;

  select * into old from rush.budget_requests where id = p_target_id for update;
  -- Someone else's request is reported as missing so ids cannot be probed.
  if not found or old.requester_id is distinct from actor then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if old.revision <> p_expected_revision then
    raise exception 'This request changed since you opened it.' using errcode = '40001', detail = rush.budget_request_json(old)::text;
  end if;
  if old.kind <> p_payload->>'kind' then changed := array_append(changed, 'kind'); end if;
  if old.title <> p_payload->>'title' then changed := array_append(changed, 'title'); end if;
  if old.category <> p_payload->>'category' then changed := array_append(changed, 'category'); end if;
  if old.amount_cents <> amount then changed := array_append(changed, 'amountCents'); end if;
  if old.spent_on is distinct from spent then changed := array_append(changed, 'spentOn'); end if;
  if old.receipt_url <> p_payload->>'receiptUrl' then changed := array_append(changed, 'receiptUrl'); end if;
  if old.notes <> p_payload->>'notes' then changed := array_append(changed, 'notes'); end if;
  -- Saving an unchanged form is not a new revision and leaves no event.
  if cardinality(changed) = 0 then return rush.budget_request_json(old); end if;
  if old.status = 'APPROVED' and changed <> array['receiptUrl'] then
    raise exception 'This request is approved. Only its receipt link can change.' using errcode = 'P0001'; end if;
  if old.status not in ('SUBMITTED', 'APPROVED') then
    raise exception 'This request is closed and can no longer change.' using errcode = 'P0001'; end if;
  update rush.budget_requests set kind = p_payload->>'kind', title = p_payload->>'title', category = p_payload->>'category', amount_cents = amount,
    spent_on = spent, receipt_url = p_payload->>'receiptUrl', notes = p_payload->>'notes', revision = revision + 1, updated_at = now(), updated_by = actor
    where id = p_target_id returning * into r;
  v_data := jsonb_build_object('kind', r.kind, 'category', r.category, 'amountCents', r.amount_cents, 'status', r.status,
    'hasReceipt', r.receipt_url <> '', 'revision', r.revision, 'changed', to_jsonb(changed));
  insert into rush.audit_events (actor_id, action, resource, resource_id, metadata)
  values (actor, 'BUDGET_REQUEST_UPDATED', 'BudgetRequest', r.id::text, v_data);
  perform rush.kernel_emit(p_command_id, p_command, 'budget_request', r.id::text, 'budget.request_updated', v_data);
  return rush.budget_request_json(r);
end; $$;

create function rush.budget_apply_act(
  p_command_id uuid, p_command text, p_target_id uuid, p_expected_revision integer, p_action text, p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := rush.actor_id();
  old rush.budget_requests%rowtype;
  r rush.budget_requests%rowtype;
  note text;
  paid date;
  keys text[];
  v_data jsonb;
begin
  if p_action is null or p_action not in ('WITHDRAW', 'APPROVE', 'DENY', 'MARK_PAID') then raise exception 'Unknown action' using errcode = '22023'; end if;
  if p_action = 'WITHDRAW' then
    if not rush.budget_is_member() then raise exception 'Active membership required' using errcode = '42501'; end if;
  elsif not rush.budget_is_board() then raise exception 'Board access required' using errcode = '42501';
  end if;
  if p_target_id is null or p_expected_revision is null or p_expected_revision < 1 then raise exception 'Invalid revision' using errcode = '22023'; end if;
  keys := case p_action when 'WITHDRAW' then '{}'::text[] when 'MARK_PAID' then array['paidOn', 'paymentNote'] else array['note'] end;
  if jsonb_typeof(p_payload) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_payload) k where k <> all (keys))
     or (select count(*) from jsonb_object_keys(p_payload)) <> cardinality(keys) then
    raise exception 'Invalid form' using errcode = '22023'; end if;
  if p_action in ('APPROVE', 'DENY') then
    if jsonb_typeof(p_payload->'note') is distinct from 'string' or char_length(p_payload->>'note') > 1000 or p_payload->>'note' ~ '^\s|\s$' then
      raise exception 'Shorten the note to 1,000 characters' using errcode = '22023'; end if;
    note := p_payload->>'note';
    if p_action = 'DENY' and note = '' then raise exception 'Say why the request is denied' using errcode = '22023'; end if;
  elsif p_action = 'MARK_PAID' then
    if jsonb_typeof(p_payload->'paidOn') is distinct from 'string' or p_payload->>'paidOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Give the date it was paid' using errcode = '22023'; end if;
    begin paid := (p_payload->>'paidOn')::date;
    exception when others then raise exception 'Give the date it was paid' using errcode = '22023';
    end;
    if jsonb_typeof(p_payload->'paymentNote') is distinct from 'string' or char_length(p_payload->>'paymentNote') > 200 or p_payload->>'paymentNote' ~ '^\s|\s$' then
      raise exception 'Shorten the payment note to 200 characters' using errcode = '22023'; end if;
  end if;

  select * into old from rush.budget_requests where id = p_target_id for update;
  if not found or (p_action = 'WITHDRAW' and old.requester_id is distinct from actor) then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if p_action <> 'WITHDRAW' and old.requester_id is not distinct from actor then
    raise exception 'Another board member has to act on your own request' using errcode = '42501'; end if;
  if old.revision <> p_expected_revision then
    raise exception 'This request changed since you opened it.' using errcode = '40001', detail = rush.budget_request_json(old)::text;
  end if;
  if (p_action = 'WITHDRAW' and old.status not in ('SUBMITTED', 'APPROVED'))
     or (p_action in ('APPROVE', 'DENY') and old.status <> 'SUBMITTED')
     or (p_action = 'MARK_PAID' and old.status <> 'APPROVED') then
    raise exception 'This request is % and cannot take that step.', lower(old.status) using errcode = 'P0001'; end if;

  if p_action = 'WITHDRAW' then
    update rush.budget_requests set status = 'WITHDRAWN', revision = revision + 1, updated_at = now(), updated_by = actor
      where id = p_target_id returning * into r;
  elsif p_action in ('APPROVE', 'DENY') then
    update rush.budget_requests set status = case p_action when 'APPROVE' then 'APPROVED' else 'DENIED' end, decision_note = note, decided_at = now(), decided_by = actor,
      revision = revision + 1, updated_at = now(), updated_by = actor
      where id = p_target_id returning * into r;
  else
    update rush.budget_requests set status = 'PAID', paid_on = paid, payment_note = p_payload->>'paymentNote', paid_recorded_at = now(), paid_recorded_by = actor,
      revision = revision + 1, updated_at = now(), updated_by = actor
      where id = p_target_id returning * into r;
  end if;
  -- Ids, state names and amounts only: never the title, notes, receipt link or notes on the decision or payment.
  v_data := jsonb_build_object('kind', r.kind, 'category', r.category, 'amountCents', r.amount_cents, 'fromStatus', old.status, 'status', r.status,
    'paidOn', r.paid_on, 'revision', r.revision);
  insert into rush.audit_events (actor_id, action, resource, resource_id, metadata)
  values (actor, case p_action when 'WITHDRAW' then 'BUDGET_REQUEST_WITHDRAWN' when 'APPROVE' then 'BUDGET_REQUEST_APPROVED' when 'DENY' then 'BUDGET_REQUEST_DENIED' else 'BUDGET_REQUEST_PAID' end,
    'BudgetRequest', r.id::text, v_data);
  perform rush.kernel_emit(p_command_id, p_command, 'budget_request', r.id::text,
    case p_action when 'WITHDRAW' then 'budget.request_withdrawn' when 'APPROVE' then 'budget.request_approved' when 'DENY' then 'budget.request_denied' else 'budget.request_paid' end,
    v_data);
  return rush.budget_request_json(r);
end; $$;

-- ------------------------------------------------------------------ commands

-- Creates the caller's request (p_request_id null, p_expected_revision 0) or edits
-- their own at p_expected_revision. Returns the request. A repeat of the same
-- command id returns the first result without running again.
create function rush.cmd_budget_submit(p_command_id uuid, p_expected_revision integer, p_request_id uuid, p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'budget.submit', rush.kernel_input_hash(jsonb_build_array(p_expected_revision, p_request_id, p_payload)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_result := rush.budget_apply_save(p_command_id, 'budget.submit', p_request_id, p_expected_revision, p_payload);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- p_action is WITHDRAW (the requester), or APPROVE, DENY, MARK_PAID (Board, never
-- on their own request).
create function rush.cmd_budget_act(p_command_id uuid, p_expected_revision integer, p_request_id uuid, p_action text, p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'budget.act', rush.kernel_input_hash(jsonb_build_array(p_expected_revision, p_request_id, p_action, p_payload)));
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_result := rush.budget_apply_act(p_command_id, 'budget.act', p_request_id, p_expected_revision, p_action, p_payload);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $$;

-- Legacy RPCs: same logic, old error codes (55000 for a stale or closed request).
create or replace function rush.save_budget_request(target_id uuid, expected_revision integer, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return rush.budget_apply_save(null, 'legacy.save_budget_request', target_id, expected_revision, payload);
exception
  when sqlstate '40001' then
    raise exception 'This request changed since you opened it. Reload before saving.' using errcode = '55000';
  when sqlstate 'P0001' then
    raise exception '%', sqlerrm using errcode = '55000';
end; $$;

create or replace function rush.act_on_budget_request(target_id uuid, expected_revision integer, action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return rush.budget_apply_act(null, 'legacy.act_on_budget_request', target_id, expected_revision, action, payload);
exception
  when sqlstate '40001' then
    raise exception 'This request changed since you opened it. Reload before saving.' using errcode = '55000';
  when sqlstate 'P0001' then
    raise exception '%', sqlerrm using errcode = '55000';
end; $$;

-- --------------------------------------------------------------------- grants
revoke all on function rush.org_roles_use_membership_compat() from public, anon, authenticated;
revoke all on function rush.org_role_has(text[]) from public, anon;
revoke all on function rush.is_current_owner() from public, anon;
revoke all on function rush.cmd_org_role_grant(uuid, uuid, text, date, date) from public, anon, authenticated;
revoke all on function rush.cmd_org_role_end(uuid, uuid, date) from public, anon, authenticated;
revoke all on function rush.budget_apply_save(uuid, text, uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function rush.budget_apply_act(uuid, text, uuid, integer, text, jsonb) from public, anon, authenticated;
revoke all on function rush.cmd_budget_submit(uuid, integer, uuid, jsonb) from public, anon, authenticated;
revoke all on function rush.cmd_budget_act(uuid, integer, uuid, text, jsonb) from public, anon, authenticated;
-- org_role_has is evaluated inside RLS policies, so signed-in users need execute.
grant execute on function rush.org_roles_use_membership_compat() to service_role;
grant execute on function rush.org_role_has(text[]) to authenticated, service_role;
grant execute on function rush.is_current_owner() to authenticated, service_role;
grant execute on function rush.cmd_org_role_grant(uuid, uuid, text, date, date) to authenticated;
grant execute on function rush.cmd_org_role_end(uuid, uuid, date) to authenticated;
grant execute on function rush.cmd_budget_submit(uuid, integer, uuid, jsonb) to authenticated;
grant execute on function rush.cmd_budget_act(uuid, integer, uuid, text, jsonb) to authenticated;
