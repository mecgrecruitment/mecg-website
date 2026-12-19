CREATE OR REPLACE FUNCTION rush.set_updated_at()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_updated_at"() TO PUBLIC, "postgres";

REVOKE ALL ON FUNCTION rush.set_updated_at() FROM authenticated;

REVOKE ALL ON FUNCTION rush.set_updated_at() FROM service_role;
