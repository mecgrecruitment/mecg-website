CREATE OR REPLACE FUNCTION rush.open_hash_stage (
  target_cycle_id text,
  stage           text,
  quorum          integer
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  cycle_row rush.rush_cycles%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.has_cycle_role(target_cycle_id, array['BOARD', 'OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into cycle_row from rush.rush_cycles where id = target_cycle_id for update;
  if cycle_row.id is null then raise exception 'cycle missing' using errcode = 'P0002'; end if;
  if cycle_row.status not in ('OPEN', 'IN_PROCESS') then
    raise exception 'cycle is not in process' using errcode = '55000';
  end if;
  if stage is null or stage not in ('APPLICATION', 'SPEED_DATING', 'GROUP_CASE') then
    raise exception 'invalid hash stage' using errcode = '22023';
  end if;
  if cycle_row.hash_stage is not null then
    raise exception 'a hash is already open' using errcode = '55000';
  end if;
  if quorum is null or quorum not between 1 and 500 then
    raise exception 'invalid quorum' using errcode = '22023';
  end if;

  update rush.rush_cycles c
  set hash_stage = stage, hash_quorum = quorum, updated_at = now()
  where c.id = cycle_row.id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, cycle_row.id, 'HASH_STAGE_OPENED', 'Cycle', cycle_row.id,
          jsonb_build_object('stage', stage, 'quorum', quorum));
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."open_hash_stage"(text, text, integer) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."open_hash_stage"(text, text, integer) FROM PUBLIC;
