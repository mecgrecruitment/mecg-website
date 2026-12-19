CREATE OR REPLACE FUNCTION rush.clear_inactive_screening_draft()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if new.status <> 'ASSIGNED' then
    delete from rush.screening_review_drafts where assignment_id = new.id;
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."clear_inactive_screening_draft"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."clear_inactive_screening_draft"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.clear_inactive_screening_draft() FROM authenticated;
