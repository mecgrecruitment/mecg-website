CREATE OR REPLACE FUNCTION rush.delete_assignment_assessments()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  delete from rush.assessments where source = any(tg_argv) and assignment_id = old.id;
  return null;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."delete_assignment_assessments"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."delete_assignment_assessments"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.delete_assignment_assessments() FROM authenticated;

REVOKE ALL ON FUNCTION rush.delete_assignment_assessments() FROM service_role;
