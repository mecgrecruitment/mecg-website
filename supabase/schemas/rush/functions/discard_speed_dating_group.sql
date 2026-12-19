CREATE OR REPLACE FUNCTION rush.discard_speed_dating_group (
  target_pair_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  pair_row rush.speed_dating_pairs%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into pair_row from rush.speed_dating_pairs where id = target_pair_id for update;
  if pair_row.id is null then raise exception 'pair missing' using errcode = 'P0002'; end if;
  if pair_row.created_by <> actor then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (
    select 1 from rush.speed_dating_pair_claims claim
    where claim.pair_id = pair_row.id and claim.submitted_at is not null
  ) then raise exception 'submitted groups cannot be discarded' using errcode = '55000'; end if;

  delete from rush.speed_dating_pairs where id = pair_row.id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  select actor, round.cycle_id, 'SPEED_DATING_GROUP_DISCARDED', 'SpeedDatingPair', pair_row.id
  from rush.rounds round
  where round.id = pair_row.round_id;

  return jsonb_build_object('pairId', pair_row.id, 'discarded', true);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."discard_speed_dating_group"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."discard_speed_dating_group"(text) FROM PUBLIC;
