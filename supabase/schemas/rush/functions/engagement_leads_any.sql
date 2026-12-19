CREATE OR REPLACE FUNCTION rush.engagement_leads_any()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select exists(select 1 from rush.project_delivery d where d.lead_id=rush.actor_id() and rush.engagement_is_lead(d.project_id));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."engagement_leads_any"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."engagement_leads_any"() FROM PUBLIC;
