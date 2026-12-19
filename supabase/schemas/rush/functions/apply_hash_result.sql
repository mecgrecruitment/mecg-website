CREATE OR REPLACE FUNCTION rush.apply_hash_result (
  target_application_id text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."apply_hash_result"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."apply_hash_result"(text) FROM PUBLIC;
