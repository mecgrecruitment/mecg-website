CREATE OR REPLACE FUNCTION rush.set_project_health (
  target_project_id text,
  flag              text,
  note              text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id();
begin
 if not rush.engagement_is_lead(target_project_id) then
  raise exception 'Only the project lead sets the weekly health flag' using errcode='42501'; end if;
 if flag is null or flag not in ('ON_TRACK','AT_RISK','OFF_TRACK') or note is null or char_length(note)>1000
  or (flag<>'ON_TRACK' and trim(note)='') then
  raise exception 'Choose a health flag and explain any risk' using errcode='22023'; end if;
 -- Only the current lead writes these fields, and each write is a fresh
 -- weekly stamp, so it does not take or bump the delivery revision.
 update rush.project_delivery set health=flag, health_note=trim(note), health_set_at=now(), health_set_by=actor
  where project_id=target_project_id and lead_id=actor;
 -- Re-checked under the row lock: a concurrent lead change wins.
 if not found then raise exception 'Only the project lead sets the weekly health flag' using errcode='42501'; end if;
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'PROJECT_HEALTH_SET','Project',target_project_id,jsonb_build_object('health',flag));
 return rush.engagement_delivery_json(target_project_id);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."set_project_health"(text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_project_health"(text, text, text) FROM PUBLIC;
