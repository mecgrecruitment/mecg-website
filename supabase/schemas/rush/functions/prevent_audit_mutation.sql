CREATE OR REPLACE FUNCTION rush.prevent_audit_mutation()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  raise exception 'audit events are append-only' using errcode = '42501';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."prevent_audit_mutation"() TO PUBLIC, "postgres";

REVOKE ALL ON FUNCTION rush.prevent_audit_mutation() FROM authenticated;

REVOKE ALL ON FUNCTION rush.prevent_audit_mutation() FROM service_role;
