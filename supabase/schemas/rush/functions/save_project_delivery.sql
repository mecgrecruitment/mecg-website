CREATE OR REPLACE FUNCTION rush.save_project_delivery (
  target_project_id text,
  expected_revision integer,
  payload           jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare d rush.project_delivery%rowtype; actor uuid := rush.actor_id(); contact date;
begin
 if not (rush.engagement_is_board() or rush.engagement_is_lead(target_project_id)) then
  raise exception 'Board or project lead access required' using errcode='42501'; end if;
 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) k where k not in ('status','milestones','risks','lastContactOn','lastContactNote')) then
  raise exception 'Invalid delivery form' using errcode='22023'; end if;
 if payload->>'status' is null or payload->>'status' not in ('SCOPING','ACTIVE','FINAL','CLOSED')
  or jsonb_typeof(payload->'lastContactOn') is distinct from 'string'
  or jsonb_typeof(payload->'lastContactNote') is distinct from 'string' or char_length(payload->>'lastContactNote')>1000 then
  raise exception 'Check the delivery fields' using errcode='22023'; end if;
 perform rush.validate_engagement_lists(payload->'milestones', payload->'risks');
 contact := rush.validate_engagement_date(payload->>'lastContactOn');
 perform rush.engagement_lock(target_project_id, expected_revision);
 update rush.project_delivery set status=payload->>'status', milestones=payload->'milestones', risks=payload->'risks',
  closed_at=case when payload->>'status'<>'CLOSED' then null when status='CLOSED' then closed_at else now() end,
  last_contact_on=contact, last_contact_note=trim(payload->>'lastContactNote'),
  revision=revision+1,
  updated_at=now(), updated_by=actor
  where project_id=target_project_id returning * into d;
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'PROJECT_DELIVERY_SAVED','Project',target_project_id,jsonb_build_object('status',d.status,'revision',d.revision,
  'milestones',jsonb_array_length(d.milestones),'openBlockers',(select count(*) from jsonb_array_elements(d.risks) r where r->>'kind'='BLOCKER' and r->>'status'='OPEN')));
 return rush.engagement_delivery_json(target_project_id);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_project_delivery"(text, integer, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_project_delivery"(text, integer, jsonb) FROM PUBLIC;
