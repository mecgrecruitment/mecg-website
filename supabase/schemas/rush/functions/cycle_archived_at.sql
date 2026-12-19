CREATE OR REPLACE FUNCTION rush.cycle_archived_at (
  c text
)
  RETURNS timestamp WITH time zone
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select case when rc.status='ARCHIVED' then coalesce(
  (select max(a.created_at) from rush.audit_events a where a.cycle_id=c and a.action='CYCLE_STATUS_CHANGED' and a.metadata->>'to'='ARCHIVED'),
  rc.updated_at) end
 from rush.rush_cycles rc where rc.id=c;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cycle_archived_at"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cycle_archived_at"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.cycle_archived_at(text) FROM authenticated;
