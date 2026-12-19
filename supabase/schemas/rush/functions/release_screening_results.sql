CREATE OR REPLACE FUNCTION rush.release_screening_results (
  target_batch_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_cycle text;
  batch_status text;
  already_released_at timestamptz;
begin
  select b.cycle_id, b.status, b.released_at into target_cycle, batch_status, already_released_at
  from rush.screening_batches b
  where b.id = target_batch_id
  for update;
  if actor is null or target_cycle is null or not rush.has_cycle_role(target_cycle, array['OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if batch_status <> 'FROZEN' then
    raise exception 'close the review before releasing scores' using errcode = '55000';
  end if;
  if already_released_at is not null then
    return;
  end if;
  update rush.screening_batches set released_at = now() where id = target_batch_id;
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id)
  values (actor, target_cycle, 'SCREENING_RESULTS_RELEASED', 'ScreeningBatch', target_batch_id);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."release_screening_results"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."release_screening_results"(text) FROM PUBLIC;
