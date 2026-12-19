CREATE OR REPLACE FUNCTION rush.create_event_slot (
  target_event_id text,
  slot_starts_at  timestamp with time zone,
  slot_ends_at    timestamp with time zone,
  slot_capacity   integer                  DEFAULT 8
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare event_row rush.events%rowtype; result_id text;
begin
  select * into event_row from rush.events where id = target_event_id for share;
  if event_row.id is null or not rush.has_cycle_capability(event_row.cycle_id, 'EVENTS')
  then raise exception 'forbidden' using errcode = '42501'; end if;
  if slot_starts_at is null or slot_ends_at is null or slot_ends_at <= slot_starts_at or slot_capacity not between 1 and 80
  then raise exception 'invalid event slot' using errcode = '22023'; end if;
  if event_row.starts_at > slot_starts_at or event_row.ends_at is null or slot_ends_at > event_row.ends_at
  then raise exception 'slot outside event bounds' using errcode = '22023'; end if;
  insert into rush.event_slots(event_id, starts_at, ends_at, capacity)
  values(target_event_id, slot_starts_at, slot_ends_at, slot_capacity) returning id into result_id;
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id)
  values(rush.actor_id(), event_row.cycle_id, 'EVENT_SLOT_CREATED', 'EventSlot', result_id);
  return result_id;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."create_event_slot"(text, timestamp WITH time zone, timestamp WITH time zone, integer) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."create_event_slot"(text, timestamp WITH time zone, timestamp WITH time zone, integer) FROM PUBLIC;
