CREATE OR REPLACE FUNCTION rush.freeze_screening_batch (
  target_batch_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid:=rush.actor_id(); target_cycle text; required_count integer; v_round text;
begin
  select cycle_id,reviews_per_application into target_cycle,required_count from rush.screening_batches where id=target_batch_id and status='PUBLISHED' for update;
  if target_cycle is null or not rush.has_cycle_capability(target_cycle,'SCREENING_ADMINISTRATION') then raise exception 'forbidden' using errcode='42501'; end if;
  if exists(select 1 from rush.screening_assignments a join rush.screening_packets p on p.id=a.packet_id where p.batch_id=target_batch_id and a.status not in ('SUBMITTED','RECUSED')) or exists(select 1 from rush.screening_packets p where p.batch_id=target_batch_id and (select count(*) from rush.screening_assignments a where a.packet_id=p.id and a.status='SUBMITTED')<>required_count) then raise exception 'three submitted reviews are required for every packet' using errcode='55000'; end if;
  update rush.screening_assignments set status='LOCKED',updated_at=now() where packet_id in(select id from rush.screening_packets where batch_id=target_batch_id) and status='SUBMITTED';
  update rush.screening_batches set status='FROZEN',frozen_at=now() where id=target_batch_id;
  select r.round_id into v_round from rush.rubrics r join rush.screening_batches b on b.rubric_id=r.id where b.id=target_batch_id;
  if v_round is not null then perform rush.transition_round_internal(v_round, 'FROZEN', 'SCREENING_FROZEN'); end if;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(actor,target_cycle,'SCREENING_FROZEN','ScreeningBatch',target_batch_id);
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."freeze_screening_batch"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."freeze_screening_batch"(text) FROM PUBLIC;
