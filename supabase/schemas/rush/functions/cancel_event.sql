CREATE OR REPLACE FUNCTION rush.cancel_event (
  target_event_id     text,
  cancellation_reason text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare current_row rush.events%rowtype; affected_rsvps integer;
begin
  select * into current_row from rush.events where id = target_event_id for update;
  if current_row.id is null then raise exception 'event missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_capability(current_row.cycle_id, 'EVENTS') then raise exception 'forbidden' using errcode = '42501'; end if;
  if current_row.status = 'CANCELLED' then return; end if;
  if current_row.status = 'CLOSED' then raise exception 'event locked' using errcode = '55000'; end if;
  if char_length(trim(cancellation_reason)) not between 1 and 1000 then raise exception 'reason required' using errcode = '22023'; end if;
  select count(*) into affected_rsvps from rush.slot_rsvps r join rush.event_slots s on s.id = r.slot_id where s.event_id = target_event_id;
  update rush.events set status = 'CANCELLED', member_grading = false, updated_at = now() where id = target_event_id;
  insert into rush.notification_outbox(cycle_id, application_id, event_id, recipient, template_key, template_version, idempotency_key)
  select distinct current_row.cycle_id, a.id, target_event_id, p.contact, 'EVENT_CANCELLED', 1,
    'event-cancelled:' || target_event_id || ':' || a.id
  from rush.slot_rsvps r join rush.event_slots s on s.id = r.slot_id
  join rush.applications a on a.id = r.application_id join rush.pnms p on p.id = a.pnm_id
  where s.event_id = target_event_id
  on conflict(event_id, application_id, template_key, template_version) do nothing;
  insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
  values(rush.actor_id(), current_row.cycle_id, 'EVENT_CANCELLED', 'Event', target_event_id,
    jsonb_build_object('reason', trim(cancellation_reason), 'affectedRsvps', affected_rsvps));
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."cancel_event"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cancel_event"(text, text) FROM PUBLIC;
