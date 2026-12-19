CREATE OR REPLACE FUNCTION rush.reset_screening_batch (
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
  n_packets integer;
  n_assignments integer;
  v_round record;
begin
  select b.cycle_id, b.status into target_cycle, batch_status
  from rush.screening_batches b
  where b.id = target_batch_id
  for update;
  if actor is null or target_cycle is null or not rush.has_cycle_capability(target_cycle, 'SCREENING_ADMINISTRATION') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if batch_status <> 'DRAFT' and (
    batch_status <> 'PUBLISHED'
    or exists (
      select 1
      from rush.screening_reviews r
      join rush.screening_assignments a on a.id = r.assignment_id
      join rush.screening_packets p on p.id = a.packet_id
      where p.batch_id = target_batch_id
    )
  ) then
    raise exception 'reviews already submitted; the batch cannot be reset' using errcode = '55000';
  end if;

  select count(*) into n_packets from rush.screening_packets where batch_id = target_batch_id;
  select count(*) into n_assignments
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  where p.batch_id = target_batch_id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, target_cycle, 'SCREENING_BATCH_RESET', 'ScreeningBatch', target_batch_id,
    jsonb_build_object('status', batch_status, 'packets', n_packets, 'assignments', n_assignments));

  delete from rush.screening_batches where id = target_batch_id;

  for v_round in
    select r.id from rush.rounds r
    where r.cycle_id = target_cycle and r.kind = 'APPLICATION_SCREEN' and r.status <> 'PUBLISHED'
      and exists (select 1 from rush.state_transitions t
                  where t.machine = 'screening_round' and t.from_state = r.status::text and t.to_state = 'PUBLISHED')
    order by r.id
  loop
    perform rush.transition_round_internal(v_round.id, 'PUBLISHED', 'SCREENING_BATCH_RESET');
  end loop;
  update rush.rubrics set frozen_at = null
  where round_id in (select id from rush.rounds where cycle_id = target_cycle and kind = 'APPLICATION_SCREEN');
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."reset_screening_batch"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."reset_screening_batch"(text) FROM PUBLIC;
