CREATE OR REPLACE FUNCTION rush.scope_assessment_draft()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if new.source = 'evaluation_draft' then
    select a.application_id, r.id, r.cycle_id into new.application_id, new.round_id, new.cycle_id
    from rush.evaluation_assignments a
    join rush.rounds r on r.id = a.round_id
    where a.id = new.assignment_id
    for key share of a;
  elsif new.source = 'screening_draft' then
    select p.application_id, r.round_id, b.cycle_id into new.application_id, new.round_id, new.cycle_id
    from rush.screening_assignments a
    join rush.screening_packets p on p.id = a.packet_id
    join rush.screening_batches b on b.id = p.batch_id
    join rush.rubrics r on r.id = new.rubric_id
    where a.id = new.assignment_id
    for key share of a;
  else
    return new;
  end if;
  if not found then
    raise exception 'assessment draft assignment or rubric does not exist' using errcode = '23503';
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."scope_assessment_draft"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."scope_assessment_draft"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.scope_assessment_draft() FROM authenticated;

REVOKE ALL ON FUNCTION rush.scope_assessment_draft() FROM service_role;
