-- A stage defines the eligible pool. Only an explicit opening brings an
-- applicant onto members' phones. Sealing stops votes, revealing discloses
-- the aggregate to the room, and recording applies that result separately.
create table rush.hash_ballot_openings (
  application_id text not null references rush.applications(id) on delete cascade,
  stage text not null check (stage in ('APPLICATION', 'SPEED_DATING', 'GROUP_CASE', 'FINAL')),
  primary key (application_id, stage)
);
alter table rush.hash_ballot_openings enable row level security;
revoke all on rush.hash_ballot_openings from public, anon, authenticated;

create table rush.hash_ballot_seals (
  application_id text not null references rush.applications(id) on delete cascade,
  stage text not null check (stage in ('APPLICATION', 'SPEED_DATING', 'GROUP_CASE', 'FINAL')),
  quorum int not null check (quorum > 0),
  yes_count int not null check (yes_count >= 0),
  no_count int not null check (no_count >= 0),
  unsure_count int not null check (unsure_count >= 0),
  revealed_at timestamptz,
  check (yes_count + no_count + unsure_count >= quorum),
  primary key (application_id, stage),
  foreign key (application_id, stage) references rush.hash_ballot_openings(application_id, stage)
);
alter table rush.hash_ballot_seals enable row level security;
revoke all on rush.hash_ballot_seals from public, anon, authenticated;

create or replace function rush.current_hash_stage(target_cycle_id text)
returns text
language sql stable security definer set search_path = ''
as $$
  select case when c.status = 'DECISION_LOCK' then 'FINAL'
              when c.status in ('OPEN', 'IN_PROCESS') then c.hash_stage end
  from rush.rush_cycles c where c.id = target_cycle_id;
$$;

-- Members can read their cycle. Keep the facilitator's preview cursor off
-- that row until this applicant's ballot has explicitly opened.
create table rush.hash_pending_presenters (
  cycle_id text primary key references rush.rush_cycles(id) on delete cascade,
  application_id text not null references rush.applications(id) on delete cascade
);
alter table rush.hash_pending_presenters enable row level security;
revoke all on rush.hash_pending_presenters from public, anon, authenticated;
grant select on rush.hash_pending_presenters to authenticated;
create policy hash_pending_presenters_staff_read on rush.hash_pending_presenters
  for select to authenticated using (
    cycle_id in (select rush.actor_cycles_with_role(array['BOARD','PANEL','OWNER']::rush.member_role[]))
  );

-- An upgraded room may already be presenting an applicant. Preserve its
-- position for staff without implicitly authorizing the first vote.
insert into rush.hash_pending_presenters (cycle_id, application_id)
select c.id, a.id
from rush.rush_cycles c
join rush.applications a on a.id = c.hash_presenting_application_id and a.cycle_id = c.id
where rush.current_hash_stage(c.id) is not null;
update rush.rush_cycles set hash_presenting_application_id = null where hash_presenting_application_id is not null;

create or replace function rush.set_hash_presenting(target_cycle_id text, target_application_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  live_stage text;
  published_id text;
begin
  if rush.actor_id() is null or not rush.has_cycle_role(target_cycle_id, array['BOARD', 'OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Serialize with opening and stage changes. An opening of the previous
  -- applicant must never move phones away from a newer presenter selection.
  perform 1 from rush.rush_cycles where id = target_cycle_id for update;
  live_stage := rush.current_hash_stage(target_cycle_id);
  if live_stage is null then raise exception 'no Hash stage is open' using errcode = '55000'; end if;
  if target_application_id is not null and not exists (
    select 1 from rush.applications a where a.id = target_application_id and a.cycle_id = target_cycle_id
  ) then raise exception 'application missing' using errcode = 'P0002'; end if;

  if target_application_id is not null and not exists (
    select 1 from rush.hash_ballot_openings o where o.application_id = target_application_id and o.stage = live_stage
  ) then
    insert into rush.hash_pending_presenters (cycle_id, application_id)
    values (target_cycle_id, target_application_id)
    on conflict (cycle_id) do update set application_id = excluded.application_id;
  else
    delete from rush.hash_pending_presenters where cycle_id = target_cycle_id;
    published_id := target_application_id;
  end if;
  update rush.rush_cycles set hash_presenting_application_id = published_id where id = target_cycle_id;
end;
$$;

-- Reopening a stage keeps past votes and immutable seals. It never resumes
-- collecting votes without a new per-applicant opening. This also covers
-- entering/leaving DECISION_LOCK and archiving a cycle with a stage still set.
create or replace function rush.end_hash_ballot_openings()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  prior_stage text := case when old.status = 'DECISION_LOCK' then 'FINAL'
                           when old.status in ('OPEN', 'IN_PROCESS') then old.hash_stage end;
  next_stage text := case when new.status = 'DECISION_LOCK' then 'FINAL'
                          when new.status in ('OPEN', 'IN_PROCESS') then new.hash_stage end;
begin
  if prior_stage is distinct from next_stage then
    new.hash_presenting_application_id := null;
    delete from rush.hash_pending_presenters where cycle_id = old.id;
    delete from rush.hash_ballot_openings o using rush.applications a
    where a.id = o.application_id and a.cycle_id = old.id and o.stage = prior_stage
      and not exists (
        select 1 from rush.hash_ballot_seals s where s.application_id = o.application_id and s.stage = o.stage
      );
  end if;
  return new;
end;
$$;
revoke all on function rush.end_hash_ballot_openings() from public, anon, authenticated, service_role;
create trigger end_hash_ballot_openings
before update of hash_stage, status on rush.rush_cycles
for each row execute function rush.end_hash_ballot_openings();

-- All three controls share the same role, cycle, stage and recusal checks.
-- The public RPCs below bind the operation. This helper is private to them.
-- Lock in the same order as cast_hash_vote so a concurrent write is either
-- counted in the immutable snapshot or rejected after the seal.
create or replace function rush.control_hash_ballot(
  target_cycle_id text, target_application_id text, expected_stage text, operation text
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  required_votes int;
  rule record;
  sealed rush.hash_ballot_seals%rowtype;
  yes_votes int;
  no_votes int;
  unsure_votes int;
  total_cast int;
begin
  if actor is null or not (
    rush.has_cycle_role(target_cycle_id, array['BOARD', 'OWNER']::rush.member_role[])
    or (coalesce(expected_stage = 'FINAL', false) and rush.has_cycle_role(target_cycle_id, array['PANEL']::rush.member_role[]))
  ) then raise exception 'forbidden' using errcode = '42501'; end if;
  if operation is null or operation not in ('OPEN', 'SEAL', 'REVEAL') then
    raise exception 'unknown ballot action' using errcode = '22023';
  end if;

  if operation = 'OPEN' then
    -- Promotion of a pending presenter writes the cycle. Acquire that lock
    -- up front so two simultaneous openings cannot deadlock on an upgrade.
    select c.hash_quorum into required_votes from rush.rush_cycles c where c.id = target_cycle_id for update;
  else
    select c.hash_quorum into required_votes from rush.rush_cycles c where c.id = target_cycle_id for share;
  end if;
  if expected_stage is null or rush.current_hash_stage(target_cycle_id) is distinct from expected_stage then
    raise exception 'the Hash stage changed. Reload the room' using errcode = '55000';
  end if;
  select * into app_row from rush.applications
  where id = target_application_id and cycle_id = target_cycle_id for update;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  if exists (select 1 from rush.conflict_declarations where application_id = app_row.id and declarer_id = actor) then
    raise exception 'conflict declared for this applicant' using errcode = '42501';
  end if;

  select * into sealed from rush.hash_ballot_seals s
  where s.application_id = app_row.id and s.stage = expected_stage;
  if operation = 'OPEN' and sealed.application_id is not null then
    raise exception 'the ballot is already sealed' using errcode = '55000';
  end if;
  if operation = 'REVEAL' and sealed.application_id is null then
    raise exception 'seal the ballot before revealing the result' using errcode = '55000';
  end if;
  if sealed.revealed_at is null then
    select * into rule from rush.hash_stage_rule(expected_stage);
    if not (app_row.status = any(rule.ballot_statuses))
       or app_row.status in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
       or exists (select 1 from rush.decisions d where d.application_id = app_row.id
          and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')) then
      raise exception 'application is not on this ballot' using errcode = '55000';
    end if;
  end if;

  if operation = 'OPEN' then
    insert into rush.hash_ballot_openings values (app_row.id, expected_stage) on conflict do nothing;
    if found then
      insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
      values (actor, target_cycle_id, 'HASH_BALLOT_OPENED', 'Application', app_row.id, jsonb_build_object('stage', expected_stage));
    end if;
    delete from rush.hash_pending_presenters
    where cycle_id = target_cycle_id and application_id = app_row.id;
    if found then
      update rush.rush_cycles set hash_presenting_application_id = app_row.id where id = target_cycle_id;
    end if;
    return 'true'::jsonb;
  end if;

  if sealed.application_id is null then
    if not exists (
      select 1 from rush.hash_ballot_openings o where o.application_id = app_row.id and o.stage = expected_stage
    ) then
      raise exception 'the facilitator has not opened voting for this applicant' using errcode = '55000';
    end if;
    select count(*) filter (where v.vote = 'YES')::int,
           count(*) filter (where v.vote = 'NO')::int,
           count(*) filter (where v.vote = 'UNSURE')::int
    into yes_votes, no_votes, unsure_votes
    from rush.hash_votes v where v.application_id = app_row.id and v.stage = expected_stage;
    if yes_votes + no_votes + unsure_votes < required_votes then
      raise exception 'not enough votes yet' using errcode = '55000';
    end if;
    insert into rush.hash_ballot_seals (application_id, stage, quorum, yes_count, no_count, unsure_count)
    values (app_row.id, expected_stage, required_votes, yes_votes, no_votes, unsure_votes)
    returning * into sealed;
    insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
    values (actor, target_cycle_id, 'HASH_BALLOT_SEALED', 'Application', app_row.id,
            jsonb_build_object('stage', expected_stage, 'quorum', required_votes));
  end if;

  total_cast := sealed.yes_count + sealed.no_count + sealed.unsure_count;
  if operation = 'SEAL' then
    return jsonb_build_object(
      'applicationId', app_row.id, 'yes', 0, 'no', 0, 'unsure', 0,
      'total', total_cast, 'quorum', sealed.quorum, 'outcome', 'SEALED'
    );
  end if;

  if sealed.revealed_at is null then
    update rush.hash_ballot_seals set revealed_at = now()
    where application_id = app_row.id and stage = expected_stage;
    insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
    values (actor, target_cycle_id, 'HASH_BALLOT_REVEALED', 'Application', app_row.id,
            jsonb_build_object('stage', expected_stage));
  end if;
  return jsonb_build_object(
    'applicationId', app_row.id, 'yes', sealed.yes_count, 'no', sealed.no_count, 'unsure', sealed.unsure_count,
    'total', total_cast, 'quorum', sealed.quorum,
    'outcome', case when rush.hash_passes(sealed.yes_count, total_cast) then 'OFFER' else 'REJECT' end
  );
end;
$$;
revoke all on function rush.control_hash_ballot(text, text, text, text) from public, anon, authenticated, service_role;

create or replace function rush.open_hash_ballot(target_cycle_id text, target_application_id text, expected_stage text)
returns boolean
language sql security definer set search_path = ''
as $$
  select rush.control_hash_ballot(target_cycle_id, target_application_id, expected_stage, 'OPEN')::boolean;
$$;
create or replace function rush.seal_hash_ballot(target_cycle_id text, target_application_id text, expected_stage text)
returns jsonb
language sql security definer set search_path = ''
as $$
  select rush.control_hash_ballot(target_cycle_id, target_application_id, expected_stage, 'SEAL');
$$;
create or replace function rush.reveal_hash_ballot(target_cycle_id text, target_application_id text, expected_stage text)
returns jsonb
language sql security definer set search_path = ''
as $$
  select rush.control_hash_ballot(target_cycle_id, target_application_id, expected_stage, 'REVEAL');
$$;

revoke all on function rush.open_hash_ballot(text, text, text),
  rush.seal_hash_ballot(text, text, text), rush.reveal_hash_ballot(text, text, text) from public, anon;
grant execute on function rush.open_hash_ballot(text, text, text),
  rush.seal_hash_ballot(text, text, text), rush.reveal_hash_ballot(text, text, text) to authenticated;

create or replace function rush.cast_hash_vote(target_application_id text, vote_value text, vote_note text, expected_cycle_id text, expected_stage text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  application_cycle_id text;
  open_stage text;
  rule record;
  clean_note text := coalesce(vote_note, '');
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select cycle_id into application_cycle_id from rush.applications where id = target_application_id
    and (expected_cycle_id is null or cycle_id = expected_cycle_id);
  perform 1 from rush.rush_cycles where id = application_cycle_id for share;
  -- Members can submit together. A seal still takes FOR UPDATE on this
  -- applicant, so it waits for all admitted votes and blocks later writers.
  -- The unique voter/application/stage key serializes edits to a single vote.
  select * into app_row from rush.applications
  where id = target_application_id and cycle_id = application_cycle_id for share;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  open_stage := rush.current_hash_stage(app_row.cycle_id);
  if expected_stage is not null and open_stage is distinct from expected_stage then
    raise exception 'the Hash stage changed. Reload before voting' using errcode = '55000';
  end if;
  if open_stage is null then
    raise exception 'voting is not open' using errcode = '55000';
  end if;
  select * into rule from rush.hash_stage_rule(open_stage);
  if not rush.has_cycle_role(app_row.cycle_id, rule.voter_roles) then
    raise exception 'membership required' using errcode = '42501';
  end if;
  if exists (
    select 1 from rush.conflict_declarations cd
    where cd.application_id = app_row.id and cd.declarer_id = actor
  ) then
    raise exception 'conflict declared for this applicant' using errcode = '42501';
  end if;
  if not (app_row.status = any(rule.ballot_statuses)) or (
    open_stage = 'FINAL' and app_row.status in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
  ) then
    raise exception 'application is not votable' using errcode = '55000';
  end if;
  -- Match the ballot's eligibility check if another workflow recorded an outcome.
  if exists (
    select 1 from rush.decisions d
    where d.application_id = app_row.id
      and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
  ) then
    raise exception 'the result is already recorded' using errcode = '55000';
  end if;
  if exists (
    select 1 from rush.hash_ballot_seals s where s.application_id = app_row.id and s.stage = open_stage
  ) then
    raise exception 'the ballot is sealed for discussion' using errcode = '55000';
  end if;
  if not exists (
    select 1 from rush.hash_ballot_openings o where o.application_id = app_row.id and o.stage = open_stage
  ) then
    raise exception 'the facilitator has not opened voting for this applicant' using errcode = '55000';
  end if;
  -- A null vote takes the member's vote back: a slip of the thumb should not
  -- count. Every check above still applies, so nothing changes once the board
  -- has stamped the applicant.
  if vote_value is null then
    delete from rush.hash_votes v
    where v.application_id = app_row.id and v.voter_id = actor and v.stage = open_stage;
    insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
    values (null, app_row.cycle_id, 'HASH_VOTE_WITHDRAWN', 'Cycle', app_row.cycle_id, '{}'::jsonb);
    return true;
  end if;
  if vote_value not in ('YES', 'NO', 'UNSURE') then
    raise exception 'invalid vote' using errcode = '22023';
  end if;
  if char_length(clean_note) > 1000 then
    raise exception 'note too long' using errcode = '22023';
  end if;

  insert into rush.hash_votes (cycle_id, application_id, voter_id, stage, vote, note)
  values (app_row.cycle_id, app_row.id, actor, open_stage, vote_value, clean_note)
  on conflict (application_id, voter_id, stage)
  do update set vote = excluded.vote, note = excluded.note, updated_at = now();

  -- No actor, and no application. Recording "Jane voted on applicant A at
  -- 8:04pm" alongside a board-readable tally hands the board the ballot: when A
  -- has one vote, the count IS Jane's vote, and the dossier page renders exactly
  -- these rows next to a name. Turnout is still countable from rush.hash_votes,
  -- which is the only thing the audit trail needed this row for.
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (null, app_row.cycle_id, 'HASH_VOTE_CAST', 'Cycle', app_row.cycle_id, '{}'::jsonb);
  return true;
end;
$$;

revoke all on function rush.cast_hash_vote(text, text, text, text, text) from public, anon;
grant execute on function rush.cast_hash_vote(text, text, text, text, text) to authenticated, service_role;

create or replace function rush.cast_hash_vote(target_application_id text, vote_value text, vote_note text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select rush.cast_hash_vote(target_application_id, vote_value, vote_note, null, null);
$$;

create or replace function rush.hash_tally(target_cycle_id text)
returns table (
  application_id text,
  yes_count int,
  no_count int,
  unsure_count int,
  total_votes int,
  quorum int,
  outcome text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  cycle_quorum int;
  open_stage text;
  rule record;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  -- Board only. `grant execute ... to authenticated` means any member could
  -- call this straight from a browser console, and a live running count is
  -- exactly what a secret ballot must not expose: seeing an applicant sitting
  -- at 3 yes / 9 no tells you how to vote. Members read the quorum they need
  -- from rush.rush_cycles.hash_quorum instead, which carries no counts.
  if not rush.has_cycle_role(
    target_cycle_id,
    array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]
  ) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  select c.hash_quorum into cycle_quorum from rush.rush_cycles c where c.id = target_cycle_id;
  if cycle_quorum is null then raise exception 'cycle missing' using errcode = 'P0002'; end if;
  -- No open vote is an empty list, not an error: the board's decision page
  -- reads this on every load, including the weeks when nothing is open.
  open_stage := rush.current_hash_stage(target_cycle_id);
  if open_stage is null then return; end if;
  select * into rule from rush.hash_stage_rule(open_stage);

  return query
  select a.id,
    case when s.revealed_at is not null then s.yes_count else 0 end,
    case when s.revealed_at is not null then s.no_count else 0 end,
    case when s.revealed_at is not null then s.unsure_count else 0 end,
    coalesce(s.yes_count + s.no_count + s.unsure_count, count(v.id)::int),
    coalesce(s.quorum, cycle_quorum),
    case
      when s.application_id is null then case when o.application_id is null then 'WAITING' else 'BLIND' end
      when s.revealed_at is null then 'SEALED'
      when rush.hash_passes(s.yes_count, s.yes_count + s.no_count + s.unsure_count) then 'OFFER'
      else 'REJECT'
    end
  from rush.applications a
  left join rush.hash_ballot_seals s on s.application_id = a.id and s.stage = open_stage
  left join rush.hash_ballot_openings o on o.application_id = a.id and o.stage = open_stage
  left join rush.hash_votes v on o.application_id is not null and s.application_id is null and v.application_id = a.id and v.stage = open_stage
  where a.cycle_id = target_cycle_id
    and a.status not in ('DRAFT', 'WITHDRAWN')
    and (s.revealed_at is not null or (
      a.status = any(rule.ballot_statuses)
      and a.status not in ('REJECTED', 'OFFERED', 'WAITLISTED')
      and not exists (
        select 1 from rush.decisions d where d.application_id = a.id
        and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
      )
    ))
    and not exists (
      select 1 from rush.conflict_declarations cd
      where cd.application_id = a.id and cd.declarer_id = rush.actor_id()
    )
  group by a.id, o.application_id, s.application_id, s.quorum, s.yes_count, s.no_count, s.unsure_count, s.revealed_at
  order by a.id;
end;
$$;

create or replace function rush.hash_notes(target_cycle_id text)
returns table (application_id text, note text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  open_stage text;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.has_cycle_role(
    target_cycle_id,
    array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]
  ) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  if not rush.has_cycle_role(target_cycle_id, array['BOARD', 'OWNER']::rush.member_role[]) then return; end if;
  -- No open vote is an empty list, not an error: the board's decision page
  -- reads this on every load, including the weeks when nothing is open.
  open_stage := rush.current_hash_stage(target_cycle_id);
  if open_stage is null then return; end if;

  -- No voter_id, and no created_at: an ordered-by-time list of notes could be
  -- lined up against the audit log's HASH_VOTE_CAST timestamps to re-attribute
  -- them. Ordering by a hash of the row id breaks that correlation.
  return query
  select v.application_id, v.note
  from rush.hash_votes v
  join rush.hash_ballot_seals s on s.application_id = v.application_id and s.stage = v.stage and s.revealed_at is not null
  where v.cycle_id = target_cycle_id
    and v.stage = open_stage
    and char_length(trim(v.note)) > 0
    and not exists (
      select 1 from rush.conflict_declarations cd
      where cd.application_id = v.application_id and cd.declarer_id = rush.actor_id()
    )
  order by v.application_id, extensions.digest(v.id, 'sha256');
end;
$$;

create or replace function rush.apply_hash_result(target_application_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  cycle_row rush.rush_cycles%rowtype;
  yes_votes int;
  no_votes int;
  unsure_votes int;
  total_cast int;
  sealed_quorum int;
  computed_outcome rush.decision_outcome;
  existing_id text;
  result_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  -- Keep the cycle in DECISION_LOCK throughout recording, with the same
  -- lock order as the vote, seal and reveal paths.
  select * into cycle_row from rush.rush_cycles c
  where c.id = (select a.cycle_id from rush.applications a where a.id = target_application_id)
  for share;
  select * into app_row from rush.applications
  where id = target_application_id and cycle_id = cycle_row.id for update;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(app_row.cycle_id, array['BOARD','PANEL','OWNER']::rush.member_role[]) then raise exception 'forbidden' using errcode = '42501'; end if;
  if cycle_row.status <> 'DECISION_LOCK' then raise exception 'voting is not open' using errcode = '55000'; end if;
  if app_row.status in ('DRAFT','WITHDRAWN') then raise exception 'application is not votable' using errcode = '55000'; end if;
  if exists (select 1 from rush.conflict_declarations where application_id = app_row.id and declarer_id = actor) then raise exception 'conflict declared for this applicant' using errcode = '42501'; end if;
  perform rush.assert_decision_ready(app_row.id);

  select id into existing_id from rush.decisions
  where application_id = app_row.id and status in ('PENDING','APPROVED','LOCKED','RELEASED');
  if existing_id is not null then return existing_id; end if;

  select s.quorum, s.yes_count, s.no_count, s.unsure_count
  into sealed_quorum, yes_votes, no_votes, unsure_votes
  from rush.hash_ballot_seals s
  where s.application_id = app_row.id and s.stage = 'FINAL' and s.revealed_at is not null;
  if sealed_quorum is null then raise exception 'reveal the sealed ballot before applying the result' using errcode = '55000'; end if;
  total_cast := yes_votes + no_votes + unsure_votes;

  computed_outcome := case when rush.hash_passes(yes_votes, total_cast) then 'OFFER' else 'REJECT' end;
  insert into rush.decisions (cycle_id, application_id, outcome, status, reason, created_by_id, locked_at, hash_derived)
  values (app_row.cycle_id, app_row.id, computed_outcome, 'LOCKED',
          format('Member vote: %s yes, %s no, %s unsure', yes_votes, no_votes, unsure_votes), actor, now(), true)
  returning id into result_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, app_row.cycle_id, 'HASH_RESULT_APPLIED', 'Decision', result_id,
          jsonb_build_object('applicationId', app_row.id, 'yesCount', yes_votes, 'noCount', no_votes,
                            'unsureCount', unsure_votes, 'totalVotes', total_cast,
                            'quorum', sealed_quorum, 'outcome', computed_outcome));
  return result_id;
end;
$$;

create or replace function rush.apply_stage_hash_result(target_application_id text, expected_cycle_id text, expected_stage text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  application_cycle_id text;
  cycle_row rush.rush_cycles%rowtype;
  open_stage text;
  rule record;
  yes_votes int;
  no_votes int;
  unsure_votes int;
  total_cast int;
  sealed_quorum int;
  next_status rush.application_status;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select cycle_id into application_cycle_id from rush.applications where id = target_application_id
    and (expected_cycle_id is null or cycle_id = expected_cycle_id);
  if application_cycle_id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(application_cycle_id, array['BOARD', 'OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Speed Dating advancement acquires this advisory lock, then the cycle
  -- and applications. Match its order when applying a stage result.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(application_cycle_id || ':SPEED_DATING', 0));
  select * into cycle_row from rush.rush_cycles where id = application_cycle_id for update;
  open_stage := rush.current_hash_stage(cycle_row.id);
  if expected_stage is not null and open_stage is distinct from expected_stage then
    raise exception 'the Hash stage changed. Reload before recording a result' using errcode = '55000';
  end if;
  if open_stage is null or open_stage = 'FINAL' then
    raise exception 'no stage vote is open' using errcode = '55000';
  end if;
  select * into app_row from rush.applications where id = target_application_id and cycle_id = application_cycle_id for update;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  select * into rule from rush.hash_stage_rule(open_stage);
  if not (app_row.status = any(rule.ballot_statuses)) then
    raise exception 'application is not on this ballot' using errcode = '55000';
  end if;
  if exists (
    select 1 from rush.conflict_declarations cd
    where cd.application_id = app_row.id and cd.declarer_id = actor
  ) then
    raise exception 'conflict declared for this applicant' using errcode = '42501';
  end if;

  select s.quorum, s.yes_count, s.no_count, s.unsure_count
  into sealed_quorum, yes_votes, no_votes, unsure_votes
  from rush.hash_ballot_seals s
  where s.application_id = app_row.id and s.stage = open_stage and s.revealed_at is not null;
  if sealed_quorum is null then raise exception 'reveal the sealed ballot before applying the result' using errcode = '55000'; end if;
  total_cast := yes_votes + no_votes + unsure_votes;

  next_status := case when rush.hash_passes(yes_votes, total_cast) then rule.pass_status else 'REJECTED'::rush.application_status end;
  if next_status = 'INVITED' then
    -- Speed Dating enrollment and evaluator staffing live in one place.
    perform rush.advance_to_speed_dating(app_row.cycle_id, array[app_row.id]);
  else
    update rush.applications a set status = next_status where a.id = app_row.id;
  end if;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, app_row.cycle_id, 'HASH_STAGE_RESULT_APPLIED', 'Application', app_row.id,
          jsonb_build_object(
            'stage', open_stage,
            'yesCount', yes_votes,
            'noCount', no_votes,
            'unsureCount', unsure_votes,
            'quorum', sealed_quorum,
            'from', app_row.status,
            'to', next_status
          ));
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, app_row.cycle_id, 'APPLICATION_STATUS_CHANGED', 'Application', app_row.id,
          jsonb_build_object('from', app_row.status, 'to', next_status));
  return next_status::text;
end;
$$;

revoke all on function rush.apply_stage_hash_result(text, text, text) from public, anon;
grant execute on function rush.apply_stage_hash_result(text, text, text) to authenticated, service_role;

create or replace function rush.apply_stage_hash_result(target_application_id text)
returns text
language sql
security definer
set search_path = ''
as $$
  select rush.apply_stage_hash_result(target_application_id, null, null);
$$;

create or replace function rush.apply_stage_hash_results(target_cycle_id text, expected_stage text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := rush.actor_id();
  cycle_row rush.rush_cycles%rowtype;
  open_stage text;
  rule record;
  target_id text;
  applied int := 0;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.has_cycle_role(target_cycle_id, array['BOARD', 'OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_cycle_id || ':SPEED_DATING', 0));
  select * into cycle_row from rush.rush_cycles where id = target_cycle_id for update;
  if cycle_row.id is null then raise exception 'cycle missing' using errcode = 'P0002'; end if;
  open_stage := rush.current_hash_stage(cycle_row.id);
  if expected_stage is not null and open_stage is distinct from expected_stage then
    raise exception 'the Hash stage changed. Reload before recording a result' using errcode = '55000';
  end if;
  if open_stage is null or open_stage = 'FINAL' then
    raise exception 'no stage vote is open' using errcode = '55000';
  end if;
  select * into rule from rush.hash_stage_rule(open_stage);

  for target_id in
    select a.id
    from rush.applications a
    where a.cycle_id = cycle_row.id
      and a.status = any(rule.ballot_statuses)
      and not exists (
        select 1 from rush.conflict_declarations cd
        where cd.application_id = a.id and cd.declarer_id = actor
      )
      and exists (
        select 1 from rush.hash_ballot_seals s
        where s.application_id = a.id and s.stage = open_stage and s.revealed_at is not null
      )
    order by a.id
  loop
    perform rush.apply_stage_hash_result(target_id, target_cycle_id, open_stage);
    applied := applied + 1;
  end loop;
  return applied;
end;
$$;
revoke all on function rush.apply_stage_hash_results(text, text) from public, anon;
grant execute on function rush.apply_stage_hash_results(text, text) to authenticated, service_role;

create or replace function rush.apply_stage_hash_results(target_cycle_id text)
returns int
language sql security definer set search_path = ''
as $$
  select rush.apply_stage_hash_results(target_cycle_id, null);
$$;

-- A single snapshot prevents an old room from displaying another stage's
-- tally while the facilitator changes stages. hash_tally enforces access.
create or replace function rush.admin_hash_live(target_cycle_id text)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'stage', rush.current_hash_stage(target_cycle_id),
    'presentingId', (select coalesce(p.application_id, c.hash_presenting_application_id)
                     from rush.rush_cycles c left join rush.hash_pending_presenters p on p.cycle_id = c.id
                     where c.id = target_cycle_id),
    'tally', (select coalesce(jsonb_agg(to_jsonb(t) order by t.application_id), '[]'::jsonb)
              from rush.hash_tally(target_cycle_id) t)
  );
$$;
revoke all on function rush.admin_hash_live(text) from public, anon;
grant execute on function rush.admin_hash_live(text) to authenticated;

create or replace function rush.hash_ballot(target_cycle_id text)
returns table (id text, name text, major text, class_year text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := rush.actor_id();
  open_stage text;
  rule record;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  -- No open vote is an empty list, not an error: the board's decision page
  -- reads this on every load, including the weeks when nothing is open.
  open_stage := rush.current_hash_stage(target_cycle_id);
  if open_stage is null then return; end if;
  select * into rule from rush.hash_stage_rule(open_stage);
  if not rush.has_cycle_role(target_cycle_id, rule.voter_roles) then
    raise exception 'membership required' using errcode = '42501';
  end if;

  return query
  select a.id, p.name, p.major, p.class_year::text
  from rush.applications a
  join rush.hash_ballot_openings o on o.application_id = a.id and o.stage = open_stage
  join rush.pnms p on p.id = a.pnm_id
  where a.cycle_id = target_cycle_id
    and a.status = any(rule.ballot_statuses)
    -- Decided and withdrawn applicants were never on the final ballot and stay
    -- off it; a stage ballot never contains these statuses so the filter costs
    -- nothing, and it holds even if a future enum value widens the FINAL list.
    and a.status not in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
    and not exists (
      select 1 from rush.conflict_declarations cd
      where cd.application_id = a.id and cd.declarer_id = actor
    )
    -- A sealed applicant remains visible for discussion until recording.
    -- member_hash_live separates these read-only rows from votable ones.
    and not exists (
      select 1 from rush.decisions d
      where d.application_id = a.id
        and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
    )
  order by p.name;
end;
$$;

create or replace function rush.hash_applicant_notes(target_application_id text)
returns table (source text, note text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  open_stage text;
  rule record;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into app_row from rush.applications where id = target_application_id;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  -- No open vote is an empty list, not an error: the phone polls this on
  -- every load, including after the board closes the stage.
  open_stage := rush.current_hash_stage(app_row.cycle_id);
  if open_stage is null then return; end if;
  select * into rule from rush.hash_stage_rule(open_stage);
  if not rush.has_cycle_role(app_row.cycle_id, rule.voter_roles) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not (app_row.status = any(rule.ballot_statuses))
     or app_row.status in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
     or rush.actor_has_application_conflict(app_row.id)
     or not exists (
       select 1 from rush.hash_ballot_openings o where o.application_id = app_row.id and o.stage = open_stage
     )
     or exists (
       select 1 from rush.decisions d where d.application_id = app_row.id
         and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
     ) then return; end if;

  -- Group Case writes its note to evaluations.evidence; Speed Dating writes
  -- it to the single criterion rating (rate_speed_dating_applicant), so read
  -- whichever the round filled in.
  -- No evaluator id, and no timestamps: ordering by a hash of the row id keeps
  -- a note from being lined up against the roster to re-attribute it.
  return query
  select round.kind, written.note
  from rush.evaluation_assignments assignment
  join rush.rounds round
    on round.id = assignment.round_id
   and round.cycle_id = app_row.cycle_id
   and round.kind in ('SPEED_DATING', 'GROUP_CASE')
  join lateral (
    select evaluation.id, evaluation.evidence
    from rush.evaluations evaluation
    where evaluation.assignment_id = assignment.id
      and evaluation.voided_at is null
      and evaluation.status in ('SUBMITTED', 'LOCKED')
    order by evaluation.version desc
    limit 1
  ) evaluation on true
  cross join lateral (
    select coalesce(
      nullif(trim(evaluation.evidence), ''),
      (
        select nullif(trim(rating.note), '')
        from rush.criterion_ratings rating
        join rush.rubric_criteria criterion on criterion.id = rating.criterion_id
        where rating.evaluation_id = evaluation.id
        order by criterion.position
        limit 1
      )
    ) note
  ) written
  where assignment.application_id = app_row.id
    and written.note is not null
  order by round.kind, extensions.digest(evaluation.id, 'sha256');
end;
$$;

create or replace function rush.authorize_headshot_access(target_application_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := rush.actor_id();
  target_application rush.applications%rowtype;
  open_stage text;
  rule record;
  on_ballot boolean := false;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  select * into target_application
  from rush.applications
  where id = target_application_id;

  if target_application.id is null then
    raise exception 'headshot not found' using errcode = 'P0002';
  end if;
  open_stage := rush.current_hash_stage(target_application.cycle_id);
  if open_stage is not null then
    select * into rule from rush.hash_stage_rule(open_stage);
    -- A portrait request checks only this applicant. Do not materialize
    -- and sort the entire ballot each time a phone loads a photo.
    on_ballot := target_application.status = any(rule.ballot_statuses)
      and target_application.status not in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
      and rush.has_cycle_role(target_application.cycle_id, rule.voter_roles)
      and exists (
        select 1 from rush.hash_ballot_openings o where o.application_id = target_application.id and o.stage = open_stage
      )
      and not exists (
        select 1 from rush.decisions d where d.application_id = target_application.id
          and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
      );
  end if;
  if not rush.has_cycle_capability(target_application.cycle_id, 'CANDIDATE_ACCESS')
     and not on_ballot
     and not exists (
       select 1 from rush.evaluation_assignments assignment
       where assignment.application_id = target_application.id and assignment.evaluator_id = actor
     )
     and not (
       rush.has_cycle_role(target_application.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
       and exists (
         select 1
         from rush.round_participations participation
         join rush.rounds round on round.id = participation.round_id
         where participation.application_id = target_application.id
           and round.kind = 'SPEED_DATING'
           and round.status in ('PUBLISHED','ACTIVE')
       )
     ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if rush.actor_has_application_conflict(target_application.id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if target_application.headshot_storage_path is null then
    raise exception 'headshot not found' using errcode = 'P0002';
  end if;

  return target_application.headshot_storage_path;
end;
$$;

create or replace function rush.member_hash_live(target_cycle_id text, target_application_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := rush.actor_id();
  cycle_row rush.rush_cycles%rowtype;
  live_stage text;
  presenting jsonb;
  shown text;
  sealed_ids jsonb;
  voting_ids jsonb;
  notes jsonb := '[]'::jsonb;
begin
  if actor is null or not exists (select 1 from rush.profiles p where p.id = actor and p.active) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;

  select c.* into cycle_row
  from rush.memberships m
  join rush.rush_cycles c on c.id = m.cycle_id
  where m.user_id = actor
    and m.active
    and (target_cycle_id is null or m.cycle_id = target_cycle_id)
    and m.role in ('MEMBER', 'BOARD', 'PANEL', 'OWNER', 'RECRUITMENT_COMMITTEE')
    and not (m.role = 'RECRUITMENT_COMMITTEE' and c.status in ('CLOSED', 'ARCHIVED'))
  order by c.created_at desc
  limit 1;
  if cycle_row.id is null then raise exception 'forbidden' using errcode = '42501'; end if;

  -- Only the facilitator's explicitly opened, eligible rows enter the poll.
  -- A presenter cursor alone must never expose an upcoming applicant.
  live_stage := rush.current_hash_stage(cycle_row.id);
  with ballot as (
    select b.*, s.application_id is not null as is_sealed
    from rush.hash_ballot(cycle_row.id) b
    left join rush.hash_ballot_seals s on s.application_id = b.id and s.stage = live_stage
  )
  select
    (select to_jsonb(b) - 'is_sealed' from ballot b where b.id = cycle_row.hash_presenting_application_id),
    (select b.id from ballot b where b.id = coalesce(nullif(target_application_id, ''), cycle_row.hash_presenting_application_id)),
    coalesce(jsonb_agg(id order by id) filter (where is_sealed), '[]'::jsonb),
    coalesce(jsonb_agg(id order by id) filter (where not is_sealed), '[]'::jsonb)
  into presenting, shown, sealed_ids, voting_ids
  from ballot;

  if shown is not null then
    select coalesce(jsonb_agg(jsonb_build_object('source', n.source, 'note', n.note) order by n.position), '[]'::jsonb)
    into notes
    from rush.hash_applicant_notes(shown) with ordinality as n(source, note, position);
  end if;

  return jsonb_build_object(
    'cycleId', cycle_row.id,
    'stage', live_stage,
    'presenting', presenting,
    'applicationId', shown,
    'sealedApplicationIds', sealed_ids,
    'openApplicationIds', voting_ids,
    'notes', notes
  );
end;
$$;

-- Keep the canonical check behind the service-role boundary and fetch the
-- cohort in one request. The scalar function still owns every evidence rule.
create or replace function rush.hash_decision_readiness(target_cycle_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(a.id, rush.is_decision_ready(a.id)), '{}'::jsonb)
  from rush.applications a
  where a.cycle_id = target_cycle_id and a.status not in ('DRAFT', 'WITHDRAWN');
$$;

revoke all on function rush.hash_decision_readiness(text) from public, anon, authenticated;
grant execute on function rush.hash_decision_readiness(text) to service_role;
