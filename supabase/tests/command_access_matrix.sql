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
insert into rush.decisions(id, cycle_id, application_id, outcome, reason, created_by_id)
select c.id, c.id, c.id, 'REJECT', 'Matrix fixture', a.id
from matrix_cycles c cross join matrix_actors a
where a.role = 'OWNER' and a.relationship = 'active';

-- The last two columns describe the exact result after authorization on live and
-- closed cycles. Stable validation errors keep cases independent of readiness.
-- %1 is the command ID, %2 the resource, %3 its cycle status, %4 the caller's cycle.
create temp table matrix_commands (
  name text primary key,
  capabilities text[] not null,
  call_template text not null,
  live_result text not null,
  closed_result text not null
);
insert into matrix_commands values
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
    '22023: invalid release snapshot', '22023: invalid release snapshot');

create temp table matrix_cases as
select a.id as actor, cmd.name, coalesce(a.role::text, 'no role') as role,
       a.relationship, c.status,
       format(cmd.call_template, gen_random_uuid(), c.id, c.status, c.id) as call,
       case when a.relationship = 'active' and not exists (
         select 1
         from unnest(cmd.capabilities) required(capability)
         where not exists (
           select 1 from rush.authz_capability grant_row
           where grant_row.role = a.role and grant_row.capability = required.capability
             and not (grant_row.blocked_when_cycle_closed and c.status = 'CLOSED')
         )
       ) then case when c.status = 'CLOSED' then cmd.closed_result else cmd.live_result end
       else '42501: forbidden' end as expected
from matrix_commands cmd
cross join matrix_actors a
cross join matrix_cycles c;

-- Both resource and supplied cycle would authorize the Owner separately.
insert into matrix_cases
select a.id, cmd.name, a.role::text, case when resource.id = 'matrix-live'
       then 'mismatched request cycle' else 'missing resource' end, 'IN_PROCESS',
       format(cmd.call_template, gen_random_uuid(), resource.id, 'IN_PROCESS',
         case when resource.id = 'matrix-live' then 'matrix-closed' else 'matrix-live' end),
       '42501: forbidden'
from matrix_commands cmd
cross join matrix_actors a
cross join (values ('matrix-live'), ('matrix-missing')) resource(id)
where a.role = 'OWNER' and a.relationship = 'active'
  and (resource.id = 'matrix-missing' or cmd.name in ('application.set_status', 'event.set_grading'));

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

select extensions.plan((select count(*)::integer from matrix_cases));
grant select on matrix_cases to authenticated;
set local role authenticated;
select extensions.is(pg_temp.command_outcome(actor, call), expected,
  format('%s / %s / %s / %s', name, role, relationship, status))
from matrix_cases
order by name, role, relationship, status;

select * from extensions.finish();
rollback;
