CREATE OR REPLACE FUNCTION rush.prevent_retired_resume_reattach()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  raise exception 'resume upload is no longer pending' using errcode = '55000';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."prevent_retired_resume_reattach"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."prevent_retired_resume_reattach"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.prevent_retired_resume_reattach() FROM authenticated;

REVOKE ALL ON FUNCTION rush.prevent_retired_resume_reattach() FROM service_role;
