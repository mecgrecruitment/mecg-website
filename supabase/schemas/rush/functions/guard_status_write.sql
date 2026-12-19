CREATE OR REPLACE FUNCTION rush.guard_status_write()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  if current_user in ('anon', 'authenticated', 'service_role') then
    raise exception 'status changes go through rush.transition_cycle / rush.transition_round' using errcode = '42501';
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."guard_status_write"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."guard_status_write"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.guard_status_write() FROM authenticated;

REVOKE ALL ON FUNCTION rush.guard_status_write() FROM service_role;
