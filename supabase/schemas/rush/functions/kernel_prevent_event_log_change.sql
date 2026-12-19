CREATE OR REPLACE FUNCTION rush.kernel_prevent_event_log_change()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  raise exception 'event_log is append-only' using errcode = '42501';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."kernel_prevent_event_log_change"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."kernel_prevent_event_log_change"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.kernel_prevent_event_log_change() FROM authenticated;
