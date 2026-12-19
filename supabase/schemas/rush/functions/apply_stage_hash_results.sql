CREATE OR REPLACE FUNCTION rush.apply_stage_hash_results (
  target_cycle_id text
)
  RETURNS integer
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select rush.apply_stage_hash_results(target_cycle_id, null);
$function$;

CREATE OR REPLACE FUNCTION rush.apply_stage_hash_results (
  target_cycle_id text,
  expected_stage  text
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."apply_stage_hash_results"(text) TO "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "rush"."apply_stage_hash_results"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."apply_stage_hash_results"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION "rush"."apply_stage_hash_results"(text, text) FROM PUBLIC;
