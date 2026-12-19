CREATE OR REPLACE FUNCTION rush.prune_rate_limits()
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  delete from rush.rate_limits where window_start < now() - interval '1 day';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."prune_rate_limits"() TO "postgres", "service_role";

COMMENT ON FUNCTION "rush"."prune_rate_limits"() IS 'Deletes rate_limits rows older than 1 day. MUST BE SCHEDULED; nothing calls it.';

REVOKE ALL ON FUNCTION "rush"."prune_rate_limits"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.prune_rate_limits() FROM authenticated;
