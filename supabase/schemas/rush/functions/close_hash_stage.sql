CREATE OR REPLACE FUNCTION rush.close_hash_stage (
  target_cycle_id text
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
  if cycle_row.hash_stage is null then return; end if;

  update rush.rush_cycles c set hash_stage = null, updated_at = now() where c.id = cycle_row.id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, cycle_row.id, 'HASH_STAGE_CLOSED', 'Cycle', cycle_row.id,
          jsonb_build_object('stage', cycle_row.hash_stage));
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."close_hash_stage"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."close_hash_stage"(text) FROM PUBLIC;
