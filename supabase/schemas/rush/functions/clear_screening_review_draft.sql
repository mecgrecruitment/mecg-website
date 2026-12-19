CREATE OR REPLACE FUNCTION rush.clear_screening_review_draft()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  delete from rush.screening_review_drafts where assignment_id = new.assignment_id;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."clear_screening_review_draft"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."clear_screening_review_draft"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.clear_screening_review_draft() FROM authenticated;
