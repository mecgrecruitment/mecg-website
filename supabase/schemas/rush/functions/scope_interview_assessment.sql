CREATE OR REPLACE FUNCTION rush.scope_interview_assessment()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  select r.cycle_id, a.round_id, a.application_id into new.cycle_id, new.round_id, new.application_id
  from rush.evaluation_assignments a
  join rush.rounds r on r.id = a.round_id
  where a.id = new.assignment_id
  for key share of a;
  if not found then
    raise exception 'interview assessment assignment does not exist' using errcode = '23503';
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."scope_interview_assessment"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."scope_interview_assessment"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.scope_interview_assessment() FROM authenticated;

REVOKE ALL ON FUNCTION rush.scope_interview_assessment() FROM service_role;
