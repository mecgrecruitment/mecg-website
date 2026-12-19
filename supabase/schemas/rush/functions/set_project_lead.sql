CREATE OR REPLACE FUNCTION rush.set_project_lead (
  target_project_id text,
  expected_revision integer,
  target_user       uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare d rush.project_delivery%rowtype; actor uuid := rush.actor_id();
begin
 if not rush.engagement_is_board() then raise exception 'Board access required' using errcode='42501'; end if;
 if target_user is not null and not exists(select 1 from rush.project_members pm join rush.profiles p on p.id=pm.user_id
  where pm.project_id=target_project_id and pm.user_id=target_user and p.active) then
  raise exception 'Staff this member on the project before making them lead' using errcode='22023'; end if;
 perform rush.engagement_lock(target_project_id, expected_revision);
 -- The health flag is the outgoing lead's judgement; a new lead starts unset.
 update rush.project_delivery set
  health=case when lead_id is distinct from target_user then null else health end,
  health_note=case when lead_id is distinct from target_user then '' else health_note end,
  health_set_at=case when lead_id is distinct from target_user then null else health_set_at end,
  health_set_by=case when lead_id is distinct from target_user then null else health_set_by end,
  lead_id=target_user, revision=revision+1, updated_at=now(), updated_by=actor
  where project_id=target_project_id returning * into d;
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'PROJECT_LEAD_SET','Project',target_project_id,jsonb_build_object('leadId',target_user,'revision',d.revision));
 return rush.engagement_delivery_json(target_project_id);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."set_project_lead"(text, integer, uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_project_lead"(text, integer, uuid) FROM PUBLIC;
