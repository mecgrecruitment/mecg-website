CREATE OR REPLACE FUNCTION rush.cycle_export_since_close (
  c text
)
  RETURNS timestamp WITH time zone
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select max(e.created_at) from rush.audit_events e
 where e.cycle_id=c and e.action='CYCLE_RECORDS_EXPORTED' and e.metadata->>'section' in ('all','records')
  and e.created_at >= coalesce((select max(s.created_at) from rush.audit_events s
   where s.cycle_id=c and s.action='CYCLE_STATUS_CHANGED' and s.metadata->>'to'='CLOSED'), '-infinity'::timestamptz);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cycle_export_since_close"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cycle_export_since_close"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.cycle_export_since_close(text) FROM authenticated;
