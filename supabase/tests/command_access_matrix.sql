begin;
set local role postgres;
set local search_path = extensions, public;

-- Exercise the RPCs as authenticated callers. The command catalogue identifies
-- the policy each call crosses. Expected role grants come from authz_capability.
update rush.rush_cycles set status = 'CLOSED' where status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK');
insert into rush.rush_cycles(id, name, status) values
  ('matrix-live', 'Matrix live cycle', 'IN_PROCESS'),
  ('matrix-closed', 'Matrix closed cycle', 'CLOSED'),
  ('matrix-other', 'Matrix unrelated cycle', 'CLOSED');

create temp table matrix_actors as
with actors(role, relationship) as (
  select role, relationship
  from unnest(enum_range(null::rush.member_role)) role
  cross join unnest(array['active', 'inactive membership', 'inactive profile', 'other cycle']) relationship
  union all
  select null, 'no membership'
)
select gen_random_uuid() as id, role, relationship from actors;

insert into auth.users(id, email, raw_user_meta_data)
select id, 'matrix-' || id || '@example.invalid', '{"display_name":"Access matrix fixture"}'
from matrix_actors;
insert into rush.auth_identities(issuer, subject, app_user_id)
select 'http://127.0.0.1:54321/auth/v1', id::text, id from matrix_actors
on conflict (issuer, subject) do nothing;
update rush.profiles p set active = false
from matrix_actors a where p.id = a.id and a.relationship = 'inactive profile';

insert into rush.memberships(user_id, cycle_id, role, active)
select a.id, c.id, a.role, a.relationship <> 'inactive membership'
from matrix_actors a
cross join rush.rush_cycles c
where c.id in ('matrix-live', 'matrix-closed', 'matrix-other')
  and case a.relationship
      when 'other cycle' then c.id = 'matrix-other'
      when 'no membership' then false
      else c.id in ('matrix-live', 'matrix-closed')
    end;

create temp table matrix_cycles as
select id, status::text as status from rush.rush_cycles where id in ('matrix-live', 'matrix-closed');
insert into rush.pnms(id, name, contact, normalized_contact)
select c.id, 'Matrix applicant', c.id || '@example.invalid', c.id || '@example.invalid' from matrix_cycles c;
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at)
select c.id, c.id, c.id, 'SUBMITTED', now() from matrix_cycles c;
insert into rush.rounds(id, cycle_id, kind, name, status, weight)
select c.id, c.id, 'MATRIX', 'Matrix round', 'DRAFT', 10 from matrix_cycles c;
insert into rush.events(id, cycle_id, name, starts_at, ends_at, checkin_opens_at, checkin_closes_at, checkin_token_digest)
select c.id, c.id, 'Matrix event', now() + interval '1 day', now() + interval '2 days',
       now(), now() + interval '2 days', c.id || '-digest'
from matrix_cycles c;
insert into rush.case_groups(id, cycle_id, name, prompt)
select id, id, 'Matrix group', 'Synthetic case prompt' from matrix_cycles;
insert into rush.evaluation_assignments(id, round_id, application_id, evaluator_id)
select c.id, c.id, c.id, a.id from matrix_cycles c cross join matrix_actors a
where a.role = 'MEMBER' and a.relationship = 'active';
insert into rush.job(id, kind, payload)
select case when status = 'CLOSED' then 'e3000000-0000-4000-8000-000000000002'::uuid
       else 'e3000000-0000-4000-8000-000000000001'::uuid end,
       'test.matrix', jsonb_build_object('cycle_id', id) from matrix_cycles;
insert into rush.job(id, kind, payload)
values ('e3000000-0000-4000-8000-000000000003', 'test.matrix', '{}');
insert into rush.decisions(id, cycle_id, application_id, outcome, reason, created_by_id)
select c.id, c.id, c.id, 'REJECT', 'Matrix fixture', a.id
from matrix_cycles c cross join matrix_actors a
where a.role = 'OWNER' and a.relationship = 'active';

-- The last two columns describe the exact result after authorization on live and
-- closed cycles. Stable validation errors keep cases independent of readiness.
-- %1 is the command ID, %2 the resource, %3 its cycle status, %4 the supplied cycle.
-- %5 names a secondary applicant, defaulting to one in the resource's cycle.
-- A job ID is built from the cycle fixture in the call template.
create temp table matrix_commands (
  name text primary key,
  capabilities text[] not null,
  call_template text not null,
  live_result text not null,
  closed_result text not null,
  alternate_capability text,
  takes_resource_and_cycle boolean not null default false
);
insert into matrix_commands(name, capabilities, call_template, live_result, closed_result) values
  ('cycle.transition', array['MANAGE_CYCLE'],
    'rush.transition_cycle(%1$L, %2$L, %3$L, %3$L)->>''changed''', 'result: false', 'result: false'),
  ('round.transition', array['MANAGE_CYCLE'],
    'rush.transition_round(%1$L, %2$L, ''DRAFT'', ''DRAFT'')->>''changed''', 'result: false', 'result: false'),
  ('application.set_status', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_application_set_status(%1$L, %4$L, %2$L, ''SUBMITTED'')::text', 'result: {}', 'result: {}'),
  ('application.set_status with a restricted outcome', array['RECRUITMENT_OPERATIONS', 'MANAGE_CYCLE'],
    'rush.cmd_application_set_status(%1$L, %4$L, %2$L, ''WITHDRAWN'')::text',
    '55000: decision and withdrawal outcomes cannot be set manually',
    '55000: decision and withdrawal outcomes cannot be set manually'),
  ('event.set_grading', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_event_set_grading(%1$L, %4$L, %2$L, true)::text', 'result: {}', '55000: cycle closed'),
  ('membership.grant', array['MANAGE_MEMBERSHIPS'],
    'rush.cmd_membership_grant(%1$L, %2$L, ''e3000000-0000-4000-8000-000000000001'', ''MEMBER'')::text',
    'P0002: user missing', 'P0002: user missing'),
  ('decision.record', array['DECIDE'],
    'rush.cmd_decision_record(%1$L, %2$L, ''invalid outcome'', ''Matrix fixture'')::text',
    '22023: Choose a valid outcome', '22023: Choose a valid outcome'),
  ('decision.approve', array['DECIDE'],
    'rush.cmd_decision_approve(%1$L, %2$L, ''APPROVED'')::text',
    '40001: This recommendation changed since you opened it.', '40001: This recommendation changed since you opened it.'),
  ('decision.release', array['RELEASE'],
    'rush.cmd_decision_release(%1$L, %2$L, ''LOCKED'')::text',
    '40001: This outcome changed since you opened it.', '40001: This outcome changed since you opened it.'),
  ('decision.release_batch', array['RELEASE'],
    'rush.cmd_decision_release_batch(%1$L, %2$L, ''{}'')::text',
    '22023: invalid release snapshot', '22023: invalid release snapshot'),
  ('membership.set_role', array['MANAGE_MEMBERSHIPS'],
    'rush.cmd_membership_set_role(%1$L, %2$L, ''e3000000-0000-4000-8000-0000000000ff'', ''MEMBER'')::text',
    'P0002: user missing', 'P0002: user missing'),
  ('membership.deactivate', array['MANAGE_MEMBERSHIPS'],
    'rush.cmd_membership_deactivate(%1$L, %2$L, ''e3000000-0000-4000-8000-0000000000ff'', '''')::text',
    '22023: reason required', '22023: reason required'),
  ('membership.restore', array['MANAGE_MEMBERSHIPS'],
    'rush.cmd_membership_restore(%1$L, %2$L, ''e3000000-0000-4000-8000-0000000000ff'')::text',
    'P0002: user missing', 'P0002: user missing'),
  ('applicant.add', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_applicant_add(%1$L, %2$L, '''', '''')::text',
    '22023: invalid applicant', '55000: cycle closed'),
  ('application.advance_speed_dating', array['MANAGE_CYCLE'],
    'rush.cmd_application_advance_speed_dating(%1$L, %4$L, array[%5$L])::text',
    'P0002: Speed Dating round missing', '55000: cycle must be open or in process'),
  ('assignment.assign', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_assignment_assign(%1$L, %4$L, %2$L, %5$L, ''e3000000-0000-4000-8000-0000000000ff'')::text',
    '42501: evaluator inactive', '55000: cycle not in process'),
  ('assignment.unassign', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_assignment_unassign(%1$L, %4$L, %2$L)->>''id''',
    'result: true', 'result: true'),
  ('assignment.reassign', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_assignment_reassign(%1$L, %4$L, %2$L, ''e3000000-0000-4000-8000-0000000000ff'')::text',
    '42501: replacement evaluator ineligible', '42501: replacement evaluator ineligible'),
  ('slot.create', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_slot_create(%1$L, %4$L, %2$L, now(), now(), 0)::text',
    '22023: invalid event slot', '22023: invalid event slot'),
  ('group.create', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_group_create(%1$L, %2$L, ''New matrix group'', ''Fixture prompt'')->>''id'' is not null',
    'result: true', 'result: true'),
  ('group.form', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_group_form(%1$L, %2$L, 1)::text',
    '22023: group size must be 2 to 10', '22023: group size must be 2 to 10'),
  ('group.assign', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_group_assign(%1$L, %4$L, %2$L, %5$L)::text',
    'result: {}', 'result: {}'),
  ('group.unassign', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_group_unassign(%1$L, %4$L, %2$L, %5$L)::text',
    'P0002: group assignment missing', 'P0002: group assignment missing'),
  ('group.delete', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_group_delete(%1$L, %4$L, %2$L)::text',
    'result: {}', 'result: {}'),
  ('hash.set_stage', array['MANAGE_CYCLE'],
    'rush.cmd_hash_set_stage(%1$L, %2$L, ''INVALID'', 2)::text',
    '22023: invalid hash stage', '55000: cycle is not in process'),
  ('hash.open_ballot', array['MANAGE_CYCLE'],
    'rush.cmd_hash_ballot(%1$L, ''open'', %4$L, %2$L, ''GROUP_CASE'')::text',
    '55000: the Hash stage changed. Reload the room', '55000: the Hash stage changed. Reload the room'),
  ('hash.seal_ballot', array['MANAGE_CYCLE'],
    'rush.cmd_hash_ballot(%1$L, ''seal'', %4$L, %2$L, ''GROUP_CASE'')::text',
    '55000: the Hash stage changed. Reload the room', '55000: the Hash stage changed. Reload the room'),
  ('hash.reveal_ballot', array['MANAGE_CYCLE'],
    'rush.cmd_hash_ballot(%1$L, ''reveal'', %4$L, %2$L, ''GROUP_CASE'')::text',
    '55000: the Hash stage changed. Reload the room', '55000: the Hash stage changed. Reload the room'),
  ('hash.open_ballot in Final', array['MANAGE_CYCLE'],
    'rush.cmd_hash_ballot(%1$L, ''open'', %4$L, %2$L, ''FINAL'')::text',
    '55000: the Hash stage changed. Reload the room', '55000: the Hash stage changed. Reload the room'),
  ('hash.seal_ballot in Final', array['MANAGE_CYCLE'],
    'rush.cmd_hash_ballot(%1$L, ''seal'', %4$L, %2$L, ''FINAL'')::text',
    '55000: the Hash stage changed. Reload the room', '55000: the Hash stage changed. Reload the room'),
  ('hash.reveal_ballot in Final', array['MANAGE_CYCLE'],
    'rush.cmd_hash_ballot(%1$L, ''reveal'', %4$L, %2$L, ''FINAL'')::text',
    '55000: the Hash stage changed. Reload the room', '55000: the Hash stage changed. Reload the room'),
  ('hash.apply_stage', array['MANAGE_CYCLE'],
    'rush.cmd_hash_apply_stage(%1$L, %2$L, ''GROUP_CASE'', null)::text',
    '55000: the Hash stage changed. Reload before recording a result', '55000: the Hash stage changed. Reload before recording a result'),
  ('hash.apply_stage for an applicant', array['MANAGE_CYCLE'],
    'rush.cmd_hash_apply_stage(%1$L, %4$L, ''GROUP_CASE'', %2$L)::text',
    '55000: the Hash stage changed. Reload before recording a result', '55000: the Hash stage changed. Reload before recording a result'),
  ('hash.set_presenting', array['MANAGE_CYCLE'],
    'rush.cmd_hash_set_presenting(%1$L, %2$L, null)::text',
    '55000: no Hash stage is open', '55000: no Hash stage is open'),
  ('hash.set_presenting for an applicant', array['MANAGE_CYCLE'],
    'rush.cmd_hash_set_presenting(%1$L, %4$L, %2$L)::text',
    '55000: no Hash stage is open', '55000: no Hash stage is open'),
  ('cycle.set_window', array['MANAGE_CYCLE'],
    'rush.cmd_cycle_set_window(%1$L, %2$L, now(), now())::text',
    '55000: application window is locked', '55000: application window is locked'),
  ('cycle.set_questions', array['MANAGE_CYCLE'],
    'rush.cmd_cycle_set_questions(%1$L, %2$L, ''[]'')::text',
    '55000: applications already submitted', '55000: applications already submitted'),
  ('rubric.set_criteria', array['MANAGE_CYCLE'],
    'rush.cmd_rubric_set_criteria(%1$L, %4$L, %2$L, ''[]'')::text',
    '22023: a rubric needs at least one criterion', '22023: a rubric needs at least one criterion'),
  ('cycle.clone', array['MANAGE_MEMBERSHIPS'],
    'rush.cmd_cycle_clone(%1$L, %2$L, '''')::text',
    '22023: invalid cycle name', '22023: invalid cycle name'),
  ('board.message.send', array['RECRUITMENT_OPERATIONS'],
    'rush.cmd_send_board_message(%1$L, %2$L, array[]::text[], ''Subject'', ''Body'')::text',
    '22023: pick at least one pipeline status', '22023: pick at least one pipeline status'),
  ('job.retry', array['MANAGE_CYCLE'],
    'rush.cmd_job_retry(%1$L, case %2$L when ''matrix-live'' then ''e3000000-0000-4000-8000-000000000001''::uuid when ''matrix-closed'' then ''e3000000-0000-4000-8000-000000000002''::uuid else ''e3000000-0000-4000-8000-0000000000ff''::uuid end)::text',
    'P0001: Only failed jobs can be retried.', 'P0001: Only failed jobs can be retried.');

update matrix_commands set takes_resource_and_cycle = true where name in (
  'application.set_status', 'application.set_status with a restricted outcome',
  'application.advance_speed_dating', 'assignment.assign', 'assignment.unassign', 'assignment.reassign',
  'slot.create', 'event.set_grading', 'group.assign', 'group.unassign', 'group.delete', 'rubric.set_criteria',
  'hash.open_ballot', 'hash.seal_ballot', 'hash.reveal_ballot',
  'hash.open_ballot in Final', 'hash.seal_ballot in Final', 'hash.reveal_ballot in Final',
  'hash.apply_stage for an applicant', 'hash.set_presenting for an applicant'
);
update matrix_commands set alternate_capability = 'DECIDE' where name in (
  'hash.open_ballot in Final', 'hash.seal_ballot in Final', 'hash.reveal_ballot in Final'
);

create temp table matrix_cases as
select a.id as actor, cmd.name, coalesce(a.role::text, 'no role') as role,
       a.relationship, c.status,
       format(cmd.call_template, gen_random_uuid(), c.id, c.status, c.id, c.id) as call,
       case
         when a.relationship = 'active' and (
           not exists (
             select 1 from unnest(cmd.capabilities) required(capability)
             where not exists (
               select 1 from rush.authz_capability grant_row
               where grant_row.role = a.role and grant_row.capability = required.capability
                 and not (grant_row.blocked_when_cycle_closed and c.status = 'CLOSED')
             )
           ) or exists (
             select 1 from rush.authz_capability grant_row
             where grant_row.role = a.role and grant_row.capability = cmd.alternate_capability
               and not (grant_row.blocked_when_cycle_closed and c.status = 'CLOSED')
           )
         ) then case when c.status = 'CLOSED' then cmd.closed_result else cmd.live_result end
         else '42501: forbidden'
       end as expected
from matrix_commands cmd
cross join matrix_actors a
cross join matrix_cycles c;

-- Both resource and supplied cycle would authorize the Owner separately.
insert into matrix_cases
select a.id, cmd.name, a.role::text, case when resource.id = 'matrix-live'
       then 'mismatched request cycle' else 'missing resource' end, 'IN_PROCESS',
       format(cmd.call_template, gen_random_uuid(), resource.id, 'IN_PROCESS',
         case when resource.id = 'matrix-live' then 'matrix-closed' else 'matrix-live' end, resource.id),
       '42501: forbidden'
from matrix_commands cmd
cross join matrix_actors a
cross join (values ('matrix-live'), ('matrix-missing')) resource(id)
where a.role = 'OWNER' and a.relationship = 'active'
  and (resource.id = 'matrix-missing' or cmd.takes_resource_and_cycle);

-- The primary resource and requested cycle agree, while the secondary applicant
-- belongs to a different cycle that the actor also manages. Group removal
-- scopes the delete to the group/applicant pair and reports the absent pair.
insert into matrix_cases
select a.id, cmd.name, a.role::text, 'secondary applicant belongs to another cycle', 'IN_PROCESS',
       format(cmd.call_template, gen_random_uuid(), 'matrix-live', 'IN_PROCESS', 'matrix-live', 'matrix-closed'),
       case when cmd.name = 'group.unassign' then 'P0002: group assignment missing'
            else '42501: forbidden' end
from matrix_commands cmd cross join matrix_actors a
where a.role = 'OWNER' and a.relationship = 'active' and strpos(cmd.call_template, '%5$L') > 0;

-- Every actor uses the same organization-wide requests. Another cycle's Board
-- membership still carries club access even when both cycles are closed.
insert into matrix_cases
select a.id, rule.name, coalesce(a.role::text, 'no role'), a.relationship, 'organization-wide',
       format(rule.call, gen_random_uuid()),
       case when a.relationship in ('active', 'other cycle') and a.role::text = any(rule.roles)
              and (not rule.current_owner or a.relationship = 'active')
            then rule.allowed else rule.denied end
from matrix_actors a cross join (values
  ('budget.submit', array['MEMBER','BOARD','OWNER','RECRUITMENT_COMMITTEE'], false,
    'rush.cmd_budget_submit(%L, 0, null, ''{}'')::text',
    '22023: Invalid request form', '42501: Active membership required'),
  ('budget.act', array['BOARD','OWNER'], false,
    'rush.cmd_budget_act(%L, 0, null, ''APPROVE'', ''{}'')::text',
    '22023: Invalid revision', '42501: Board access required'),
  ('org_role.grant', array['OWNER'], true,
    'rush.cmd_org_role_grant(%L, null, ''INVALID'', null, null)::text',
    '22023: Unknown role', '42501: Owner access required'),
  ('org_role.end', array['OWNER'], true,
    'rush.cmd_org_role_end(%L, ''e3000000-0000-4000-8000-0000000000ff'', null)::text',
    'P0002: Role not found', '42501: Owner access required'),
  ('job.retry without a cycle', array['OWNER'], true,
    'rush.cmd_job_retry(%L, ''e3000000-0000-4000-8000-000000000003'')::text',
    'P0001: Only failed jobs can be retried.', '42501: forbidden')
) as rule(name, roles, current_owner, call, allowed, denied);

-- An applicant is entitled to act on their own offer by identity. Roles,
-- including Owner and Panel, do not grant a response on somebody else's behalf.
insert into rush.pnms(id, name, contact, normalized_contact, auth_user_id)
select 'matrix-offer', 'Matrix offer', 'matrix-offer@example.invalid', 'matrix-offer@example.invalid', id
from matrix_actors where relationship = 'no membership';
insert into rush.applications(id, pnm_id, cycle_id, status, submitted_at)
values ('matrix-offer', 'matrix-offer', 'matrix-closed', 'OFFERED', now());
insert into rush.decisions(id, cycle_id, application_id, outcome, status, reason, created_by_id)
select 'matrix-offer', 'matrix-closed', 'matrix-offer', 'OFFER', 'RELEASED', 'Matrix fixture', id
from matrix_actors where role = 'OWNER' and relationship = 'active';
insert into matrix_cases
select a.id, 'offer.respond', coalesce(a.role::text, 'no role'),
       case when a.relationship = 'no membership' then 'owns application' else a.relationship end, 'CLOSED',
       format('rush.cmd_offer_respond(%L, ''matrix-offer'', true, null)->>''response''', gen_random_uuid()),
       case when a.relationship = 'no membership' then 'result: ACCEPTED' else 'P0002: no offer' end
from matrix_actors a;

-- A caller with no matching draft cannot use a supplied revision. The existing
-- applicant submission remains replayable by its owner across status changes.
insert into matrix_cases
select a.id, 'application.submit', coalesce(a.role::text, 'no role'), a.relationship, c.status,
       format('rush.cmd_submit_application(%L, ''e3000000-0000-4000-8000-0000000000ff'', %L, ''Matrix applicant'', ''matrix-submitter@example.invalid'')->>''submittedNow''',
              gen_random_uuid(), c.id),
       case when a.relationship = 'no membership' and c.status = 'CLOSED' then 'result: false'
            else '40001: draft revision conflict' end
from matrix_actors a cross join matrix_cycles c;

-- Recusal applies even to Panel and Owner seats that can usually decide.
insert into rush.pnms(id, name, contact, normalized_contact)
values ('matrix-recusal', 'Recusal fixture', 'matrix-recusal@example.invalid', 'matrix-recusal@example.invalid');
insert into rush.applications(id, pnm_id, cycle_id, status)
values ('matrix-recusal', 'matrix-recusal', 'matrix-live', 'SUBMITTED');
insert into rush.decisions(id, cycle_id, application_id, outcome, reason, created_by_id)
select 'matrix-recusal', 'matrix-live', 'matrix-recusal', 'REJECT', 'Recusal fixture', a.id
from matrix_actors a where a.role = 'OWNER' and a.relationship = 'active';
insert into rush.conflict_declarations(application_id, declarer_id, reason)
select 'matrix-recusal', a.id, 'Synthetic recusal'
from matrix_actors a where a.role in ('OWNER', 'PANEL') and a.relationship = 'active';
insert into matrix_cases
select a.id, checks.name, a.role::text, 'recused', 'IN_PROCESS',
       format(checks.call_template, gen_random_uuid()), '42501: conflict declared'
from matrix_actors a cross join (values
  ('decision.record', 'rush.cmd_decision_record(%L, ''matrix-recusal'', ''REJECT'', ''Matrix fixture'')::text'),
  ('decision.approve', 'rush.cmd_decision_approve(%L, ''matrix-recusal'', ''APPROVED'')::text'),
  ('decision.release', 'rush.cmd_decision_release(%L, ''matrix-recusal'', ''LOCKED'')::text')
) as checks(name, call_template)
where a.role in ('OWNER', 'PANEL') and a.relationship = 'active';

create function pg_temp.command_outcome(actor uuid, call text) returns text language plpgsql as $$
declare outcome text;
begin
  perform set_config('request.jwt.claim.sub', actor::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'iss', 'http://127.0.0.1:54321/auth/v1', 'sub', actor, 'role', 'authenticated')::text, true);
  begin
    execute 'select ' || call into outcome;
    -- Roll back writes and command receipts even when a command succeeds.
    raise sqlstate 'ZX001' using message = 'result: ' || coalesce(outcome, '(null)');
  exception when sqlstate 'ZX001' then
    return sqlerrm;
  when others then
    return sqlstate || ': ' || sqlerrm;
  end;
end;
$$;

select extensions.plan((select count(*)::integer + 2 from matrix_cases));
select extensions.is_empty(
  $$select p.proname from pg_proc p
    where p.pronamespace = 'rush'::regnamespace
      and (p.proname like 'cmd\_%' or p.proname in ('transition_cycle', 'transition_round'))
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    except select substring(call from '^rush[.]([a-z_]+)[(]') from matrix_cases$$,
  'every authenticated kernel command has a matrix case'
);
select extensions.is_empty(
  $$select p.proname from pg_proc p
    where p.pronamespace = 'rush'::regnamespace
      and (p.proname like 'cmd\_%' or p.proname in ('transition_cycle', 'transition_round'))
      and has_function_privilege('anon', p.oid, 'EXECUTE')$$,
  'the kernel command RPCs have no anonymous grant'
);
grant select on matrix_cases to authenticated;
set local role authenticated;
select extensions.is(pg_temp.command_outcome(actor, call), expected,
  format('%s / %s / %s / %s', name, role, relationship, status))
from matrix_cases
order by name, role, relationship, status;

select * from extensions.finish();
rollback;
