CREATE OR REPLACE FUNCTION rush.prevent_retired_headshot_reattach()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  raise exception 'headshot upload is no longer pending' using errcode = '55000';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."prevent_retired_headshot_reattach"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."prevent_retired_headshot_reattach"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.prevent_retired_headshot_reattach() FROM authenticated;

REVOKE ALL ON FUNCTION rush.prevent_retired_headshot_reattach() FROM service_role;
