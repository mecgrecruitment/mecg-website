CREATE OR REPLACE FUNCTION rush.scope_screening_assessment()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  select b.cycle_id, r.round_id, p.application_id, b.rubric_id,
    (case a.status when 'LOCKED' then 'LOCKED' when 'RECUSED' then 'VOID' else 'SUBMITTED' end)::rush.evaluation_status,
    greatest(new.submitted_at, a.updated_at),
    case when a.status = 'RECUSED' then a.updated_at end
  into new.cycle_id, new.round_id, new.application_id, new.rubric_id,
    new.status, new.updated_at, new.voided_at
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  join rush.rubrics r on r.id = b.rubric_id
  where a.id = new.assignment_id
  for key share of a;
  if not found then
    raise exception 'screening assessment assignment does not exist' using errcode = '23503';
  end if;
  new.created_at := new.submitted_at;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."scope_screening_assessment"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."scope_screening_assessment"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.scope_screening_assessment() FROM authenticated;

REVOKE ALL ON FUNCTION rush.scope_screening_assessment() FROM service_role;
