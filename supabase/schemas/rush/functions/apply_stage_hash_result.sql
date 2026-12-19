CREATE OR REPLACE FUNCTION rush.apply_stage_hash_result (
  target_application_id text
)
  RETURNS text
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select rush.apply_stage_hash_result(target_application_id, null, null);
$function$;

CREATE OR REPLACE FUNCTION rush.apply_stage_hash_result (
  target_application_id text,
  expected_cycle_id     text,
  expected_stage        text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."apply_stage_hash_result"(text) TO "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "rush"."apply_stage_hash_result"(text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."apply_stage_hash_result"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION "rush"."apply_stage_hash_result"(text, text, text) FROM PUBLIC;
