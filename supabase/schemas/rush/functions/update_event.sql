CREATE OR REPLACE FUNCTION rush.update_event (
  target_event_id  text,
  event_name       text,
  event_kind       text,
  event_location   text,
  event_visibility text,
  event_starts_at  timestamp with time zone,
  event_ends_at    timestamp with time zone,
  opens_at         timestamp with time zone,
  closes_at        timestamp with time zone
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare current_row rush.events%rowtype;
begin
  select * into current_row from rush.events where id = target_event_id for update;
  if current_row.id is null then raise exception 'event missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_capability(current_row.cycle_id, 'EVENTS') then raise exception 'forbidden' using errcode = '42501'; end if;
  if current_row.status in ('CLOSED', 'CANCELLED') then raise exception 'event locked' using errcode = '55000'; end if;
  if current_row.status = 'PUBLISHED' and event_starts_at is distinct from current_row.starts_at and event_starts_at < now()
  then raise exception 'published event cannot move into the past' using errcode = '22023'; end if;
  if char_length(trim(event_name)) not between 1 and 160
    or char_length(trim(event_kind)) not between 1 and 80
    or event_visibility not in ('PUBLIC', 'INVITE', 'INTERNAL')
    or (nullif(trim(event_location), '') is not null and char_length(trim(event_location)) > 200)
    or event_ends_at <= event_starts_at or closes_at <= opens_at
  then raise exception 'invalid event' using errcode = '22023'; end if;

  perform id from rush.event_slots where event_id = target_event_id order by id for update;
  if exists(select 1 from rush.event_slots where event_id = target_event_id
    and (starts_at < event_starts_at or ends_at > event_ends_at))
  then raise exception 'existing slot outside event bounds' using errcode = '22023'; end if;

  update rush.events set
    name = trim(event_name), kind = trim(event_kind), location = nullif(trim(event_location), ''),
    visibility = event_visibility, starts_at = event_starts_at, ends_at = event_ends_at,
    checkin_opens_at = opens_at, checkin_closes_at = closes_at, updated_at = now()
  where id = target_event_id;
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
  values(rush.actor_id(), current_row.cycle_id, 'EVENT_UPDATED', 'Event', target_event_id,
    jsonb_build_object('before', jsonb_build_object('name', current_row.name, 'kind', current_row.kind,
      'location', current_row.location, 'visibility', current_row.visibility, 'startsAt', current_row.starts_at,
      'endsAt', current_row.ends_at, 'checkinOpensAt', current_row.checkin_opens_at, 'checkinClosesAt', current_row.checkin_closes_at)));
end $function$;

GRANT EXECUTE
  ON FUNCTION "rush"."update_event"(text, text, text, text, text, timestamp WITH time zone, timestamp WITH time zone, timestamp WITH time zone, timestamp WITH time zone)
  TO "authenticated", "postgres", "service_role";

REVOKE ALL
  ON FUNCTION "rush"."update_event"(text, text, text, text, text, timestamp WITH time zone, timestamp WITH time zone, timestamp WITH time zone, timestamp WITH time zone)
  FROM PUBLIC;
