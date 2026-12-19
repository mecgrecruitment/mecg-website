CREATE OR REPLACE FUNCTION rush.set_event_grading (
  target_event_id text,
  enabled         boolean
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  event_row rush.events%rowtype;
begin
  select * into event_row from rush.events where id = target_event_id for update;
  if event_row.id is null then raise exception 'event missing' using errcode = 'P0002'; end if;
  if event_row.cycle_id is null or not rush.has_cycle_capability(event_row.cycle_id, 'EVENTS') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from rush.rush_cycles where id = event_row.cycle_id and status in ('CLOSED', 'ARCHIVED')) then
    raise exception 'cycle closed' using errcode = '55000';
  end if;
  update rush.events set member_grading = enabled where id = target_event_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), event_row.cycle_id, 'EVENT_GRADING_SET', 'Event', target_event_id, jsonb_build_object('enabled', enabled));
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_event_grading"(text, boolean) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_event_grading"(text, boolean) FROM PUBLIC;
