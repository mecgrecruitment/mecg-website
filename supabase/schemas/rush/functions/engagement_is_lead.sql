CREATE OR REPLACE FUNCTION rush.engagement_is_lead (
  target_project_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select exists(select 1 from rush.project_delivery d
  join rush.project_members pm on pm.project_id=d.project_id and pm.user_id=d.lead_id
  join rush.profiles p on p.id=d.lead_id
  where d.project_id=target_project_id and d.lead_id=rush.actor_id() and p.active
   and exists(select 1 from rush.memberships m where m.user_id=d.lead_id and m.active));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."engagement_is_lead"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."engagement_is_lead"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.engagement_is_lead(text) FROM authenticated;
