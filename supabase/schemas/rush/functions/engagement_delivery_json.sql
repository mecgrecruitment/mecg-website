CREATE OR REPLACE FUNCTION rush.engagement_delivery_json (
  target_project_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  'projectId',pr.id,'title',pr.title,'clientLabel',pr.client_label,'semester',pr.semester,
  'status',coalesce(d.status,'SCOPING'),'closedAt',d.closed_at,'leadId',d.lead_id,
  'leadName',(select p.display_name from rush.profiles p where p.id=d.lead_id),
  'leadStaffed',d.lead_id is not null and exists(select 1 from rush.project_members pm where pm.project_id=pr.id and pm.user_id=d.lead_id),
  'health',d.health,'healthNote',coalesce(d.health_note,''),'healthSetAt',d.health_set_at,
  'healthSetByName',(select p.display_name from rush.profiles p where p.id=d.health_set_by),
  'lastContactOn',coalesce(d.last_contact_on::text,''),'lastContactNote',coalesce(d.last_contact_note,''),
  'milestones',coalesce(d.milestones,'[]'::jsonb),'risks',coalesce(d.risks,'[]'::jsonb),
  'revision',coalesce(d.revision,0),'updatedAt',d.updated_at,
  'isLead',rush.engagement_is_lead(pr.id),
  'staff',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name) order by p.display_name)
    from rush.project_members pm join rush.profiles p on p.id=pm.user_id where pm.project_id=pr.id and p.active),'[]'::jsonb))
 from rush.projects pr left join rush.project_delivery d on d.project_id=pr.id where pr.id=target_project_id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."engagement_delivery_json"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."engagement_delivery_json"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.engagement_delivery_json(text) FROM authenticated;
