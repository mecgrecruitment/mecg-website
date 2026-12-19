CREATE OR REPLACE FUNCTION rush.commit_screening_assignments (
  target_batch_id text,
  proposal        jsonb,
  commitment      text,
  summary         jsonb
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid:=rush.actor_id(); target_cycle text; required_count integer; inserted_count integer; v_round text;
begin
  select cycle_id,reviews_per_application into target_cycle,required_count from rush.screening_batches where id=target_batch_id and status='DRAFT' for update;
  if target_cycle is null or not rush.has_cycle_capability(target_cycle,'SCREENING_ADMINISTRATION') then raise exception 'forbidden' using errcode='42501'; end if;
  if jsonb_typeof(proposal)<>'array' or char_length(commitment)<>64 then raise exception 'invalid proposal' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(proposal) x where jsonb_typeof(x)<>'object' or jsonb_typeof(x->'packetId')<>'string' or jsonb_typeof(x->'reviewerId')<>'string' or (x->>'packetId') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$' or (x->>'reviewerId') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$') then raise exception 'invalid assignment identifiers' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(proposal) x group by x->>'packetId',x->>'reviewerId' having count(*)>1) then raise exception 'duplicate assignment proposal' using errcode='22023'; end if;
  if exists(select 1 from rush.screening_packets where batch_id=target_batch_id and redaction_status<>'APPROVED') then raise exception 'every packet requires approval' using errcode='55000'; end if;
  if exists(select 1 from jsonb_array_elements(proposal) x where not exists(select 1 from rush.screening_packets p where p.id=x->>'packetId' and p.batch_id=target_batch_id and p.redaction_status='APPROVED') or not exists(select 1 from rush.screening_reviewers r where r.batch_id=target_batch_id and r.reviewer_id=(x->>'reviewerId')::uuid and r.active) or not rush.is_eligible_screening_reviewer(target_cycle,(x->>'reviewerId')::uuid) or exists(select 1 from rush.screening_packets p join rush.conflict_declarations c on c.application_id=p.application_id where p.id=x->>'packetId' and c.declarer_id=(x->>'reviewerId')::uuid)) then raise exception 'proposal contains an ineligible assignment' using errcode='42501'; end if;
  if exists(select 1 from rush.screening_packets p where p.batch_id=target_batch_id and (select count(*) from jsonb_array_elements(proposal) x where x->>'packetId'=p.id)<>required_count) then raise exception 'every packet needs distinct reviewers' using errcode='22023'; end if;
  if exists(select 1 from rush.screening_reviewers r where r.batch_id=target_batch_id and (select count(*) from jsonb_array_elements(proposal) x where x->>'reviewerId'=r.reviewer_id::text)>r.capacity) then raise exception 'reviewer capacity exceeded' using errcode='22023'; end if;
  insert into rush.screening_assignments(packet_id,reviewer_id) select x->>'packetId',(x->>'reviewerId')::uuid from jsonb_array_elements(proposal) x;
  get diagnostics inserted_count=row_count;
  update rush.screening_batches set status='PUBLISHED',seed_commitment=commitment,published_at=now() where id=target_batch_id;
  select r.round_id into v_round from rush.rubrics r join rush.screening_batches b on b.rubric_id=r.id where b.id=target_batch_id;
  if v_round is not null then perform rush.transition_round_internal(v_round, 'ACTIVE', 'SCREENING_DISTRIBUTED'); end if;
  update rush.rubrics set frozen_at=now() where id=(select rubric_id from rush.screening_batches where id=target_batch_id);
  insert into rush.screening_distribution_runs(batch_id,seed_commitment,assignment_count,summary,created_by) values(target_batch_id,commitment,inserted_count,summary,actor);
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata) values(actor,target_cycle,'SCREENING_DISTRIBUTED','ScreeningBatch',target_batch_id,jsonb_build_object('assignments',inserted_count));
  return inserted_count;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."commit_screening_assignments"(text, jsonb, text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."commit_screening_assignments"(text, jsonb, text, jsonb) FROM PUBLIC;
