CREATE OR REPLACE FUNCTION rush.screening_assignment_inputs (
  target_batch_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare target_cycle text;
begin
  select cycle_id into target_cycle from rush.screening_batches where id=target_batch_id and status='DRAFT';
  if target_cycle is null or not rush.has_cycle_capability(target_cycle,'SCREENING_ADMINISTRATION') then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object('packets',(select coalesce(jsonb_agg(jsonb_build_object('packetId',p.id,'eligibleReviewerIds',(select coalesce(jsonb_agg(sr.reviewer_id),'[]'::jsonb) from rush.screening_reviewers sr where sr.batch_id=target_batch_id and sr.active and rush.is_eligible_screening_reviewer(target_cycle,sr.reviewer_id) and not exists(select 1 from rush.conflict_declarations c where c.application_id=p.application_id and c.declarer_id=sr.reviewer_id)))),'[]'::jsonb) from rush.screening_packets p where p.batch_id=target_batch_id and p.redaction_status='APPROVED'),'reviewers',(select coalesce(jsonb_agg(jsonb_build_object('reviewerId',reviewer_id,'capacity',capacity)),'[]'::jsonb) from rush.screening_reviewers where batch_id=target_batch_id and active and rush.is_eligible_screening_reviewer(target_cycle,reviewer_id)));
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."screening_assignment_inputs"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."screening_assignment_inputs"(text) FROM PUBLIC;
