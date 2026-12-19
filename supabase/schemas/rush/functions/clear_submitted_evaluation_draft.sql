CREATE OR REPLACE FUNCTION rush.clear_submitted_evaluation_draft()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if new.status in ('SUBMITTED', 'LOCKED') then
    delete from rush.evaluation_drafts where assignment_id = new.assignment_id;
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."clear_submitted_evaluation_draft"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."clear_submitted_evaluation_draft"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.clear_submitted_evaluation_draft() FROM authenticated;
