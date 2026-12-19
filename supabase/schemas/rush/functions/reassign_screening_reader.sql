CREATE OR REPLACE FUNCTION rush.reassign_screening_reader (
  target_batch_id    text,
  target_reviewer_id uuid
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_cycle text;
  a record;
  replacement uuid;
  n_reassigned integer := 0;
begin
  select b.cycle_id into target_cycle
  from rush.screening_batches b
  where b.id = target_batch_id and b.status = 'PUBLISHED'
  for update;
  if actor is null or target_cycle is null or not rush.has_cycle_capability(target_cycle, 'SCREENING_ADMINISTRATION') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  for a in
    select sa.id, sa.packet_id, p.application_id
    from rush.screening_assignments sa
    join rush.screening_packets p on p.id = sa.packet_id
    where p.batch_id = target_batch_id and sa.reviewer_id = target_reviewer_id and sa.status = 'ASSIGNED'
    order by p.candidate_code
  loop
    update rush.screening_assignments set status = 'RECUSED', updated_at = now() where id = a.id;
    select sr.reviewer_id into replacement
    from rush.screening_reviewers sr
    where sr.batch_id = target_batch_id and sr.active and sr.reviewer_id <> target_reviewer_id
      and rush.is_eligible_screening_reviewer(target_cycle, sr.reviewer_id)
      and not exists (select 1 from rush.screening_assignments x where x.packet_id = a.packet_id and x.reviewer_id = sr.reviewer_id)
      and not exists (select 1 from rush.conflict_declarations c where c.application_id = a.application_id and c.declarer_id = sr.reviewer_id)
      and (select count(*) from rush.screening_assignments x join rush.screening_packets p2 on p2.id = x.packet_id where p2.batch_id = target_batch_id and x.reviewer_id = sr.reviewer_id and x.status <> 'RECUSED') < sr.capacity
    order by (select count(*) from rush.screening_assignments x join rush.screening_packets p2 on p2.id = x.packet_id where p2.batch_id = target_batch_id and x.reviewer_id = sr.reviewer_id and x.status <> 'RECUSED'), random()
    limit 1;
    if replacement is null then
      raise exception 'no eligible replacement reader for packet %', a.packet_id using errcode = '55000';
    end if;
    insert into rush.screening_assignments (packet_id, reviewer_id) values (a.packet_id, replacement);
    n_reassigned := n_reassigned + 1;
  end loop;

  update rush.screening_reviewers set active = false
  where batch_id = target_batch_id and reviewer_id = target_reviewer_id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, target_cycle, 'SCREENING_READER_REASSIGNED', 'ScreeningBatch', target_batch_id,
    jsonb_build_object('reviewerId', target_reviewer_id, 'reassigned', n_reassigned));

  return n_reassigned;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."reassign_screening_reader"(text, uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."reassign_screening_reader"(text, uuid) FROM PUBLIC;
