CREATE OR REPLACE FUNCTION rush.resolve_provisioning_incident (
  target_incident_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare incident rush.provisioning_incidents%rowtype; actor uuid := rush.actor_id();
begin
  if actor is null then raise exception 'unauthorized' using errcode='42501'; end if;
  select * into incident from rush.provisioning_incidents where id=target_incident_id for update;
  if incident.id is null then raise exception 'incident missing' using errcode='P0002'; end if;
  if not rush.has_cycle_role(incident.cycle_id,array['OWNER']::rush.member_role[]) then raise exception 'owner role required' using errcode='42501'; end if;
  if incident.resolved_at is not null then return; end if;
  update rush.provisioning_incidents set resolved_at=now(),resolved_by=actor where id=incident.id;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
  values(actor,incident.cycle_id,'PROVISIONING_INCIDENT_RESOLVED','ProvisioningIncident',incident.id::text,
    jsonb_build_object('incidentId',incident.id));
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."resolve_provisioning_incident"(uuid) TO "authenticated", "postgres";

REVOKE ALL ON FUNCTION "rush"."resolve_provisioning_incident"(uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.resolve_provisioning_incident(uuid) FROM service_role;
