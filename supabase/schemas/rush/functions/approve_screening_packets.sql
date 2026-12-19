CREATE OR REPLACE FUNCTION rush.approve_screening_packets (
  target_batch_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_cycle text;
  p record;
  n_ok integer := 0;
  failures jsonb := '[]'::jsonb;
begin
  select b.cycle_id into target_cycle
  from rush.screening_batches b
  where b.id = target_batch_id and b.status = 'DRAFT';
  if actor is null or target_cycle is null or not rush.has_cycle_capability(target_cycle, 'SCREENING_ADMINISTRATION') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  for p in
    select id, candidate_code
    from rush.screening_packets
    where batch_id = target_batch_id and redaction_status = 'PENDING'
    order by candidate_code
  loop
    begin
      perform rush.approve_screening_packet(p.id, true);
      n_ok := n_ok + 1;
    exception when others then
      failures := failures || jsonb_build_object('packetId', p.id, 'code', p.candidate_code, 'reason', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('approved', n_ok, 'failed', failures);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."approve_screening_packets"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."approve_screening_packets"(text) FROM PUBLIC;
