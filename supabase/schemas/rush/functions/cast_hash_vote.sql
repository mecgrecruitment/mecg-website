CREATE OR REPLACE FUNCTION rush.cast_hash_vote (
  target_application_id text,
  vote_value            text,
  vote_note             text
)
  RETURNS boolean
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select rush.cast_hash_vote(target_application_id, vote_value, vote_note, null, null);
$function$;

CREATE OR REPLACE FUNCTION rush.cast_hash_vote (
  target_application_id text,
  vote_value            text,
  vote_note             text,
  expected_cycle_id     text,
  expected_stage        text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cast_hash_vote"(text, text, text) TO "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "rush"."cast_hash_vote"(text, text, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cast_hash_vote"(text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION "rush"."cast_hash_vote"(text, text, text, text, text) FROM PUBLIC;
