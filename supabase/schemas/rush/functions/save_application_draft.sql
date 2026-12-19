CREATE OR REPLACE FUNCTION rush.save_application_draft (
  payload jsonb
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  raise exception 'reload the application to save with a revision' using errcode = '55000';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."save_application_draft"(jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_application_draft"(jsonb) FROM PUBLIC;
