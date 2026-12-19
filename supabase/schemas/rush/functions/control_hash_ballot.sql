CREATE OR REPLACE FUNCTION rush.control_hash_ballot (
  target_cycle_id       text,
  target_application_id text,
  expected_stage        text,
  operation             text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."control_hash_ballot"(text, text, text, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."control_hash_ballot"(text, text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.control_hash_ballot(text, text, text, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.control_hash_ballot(text, text, text, text) FROM service_role;
