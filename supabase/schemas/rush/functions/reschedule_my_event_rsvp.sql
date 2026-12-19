CREATE OR REPLACE FUNCTION rush.reschedule_my_event_rsvp (
  current_slot_id text,
  next_slot_id    text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid:=rush.actor_id(); current_slot rush.event_slots%rowtype; next_slot rush.event_slots%rowtype; event_row rush.events%rowtype; app_row rush.applications%rowtype; booking rush.slot_rsvps%rowtype; taken integer;
begin
  if actor is null then raise exception 'unauthorized' using errcode='42501'; end if;
  select * into current_slot from rush.event_slots where id=current_slot_id;
  select * into next_slot from rush.event_slots where id=next_slot_id;
  if current_slot.id is null or next_slot.id is null then raise exception 'slot missing' using errcode='P0002'; end if;
  if current_slot.event_id<>next_slot.event_id then raise exception 'replacement must be for the same event' using errcode='22023'; end if;
  select * into event_row from rush.events where id=current_slot.event_id;
  select a.* into app_row from rush.applications a join rush.pnms p on p.id=a.pnm_id where p.auth_user_id=actor and a.cycle_id=event_row.cycle_id;
  if app_row.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rsvp:'||app_row.id||':'||event_row.id,0));
  perform 1 from rush.event_slots where id in (current_slot_id,next_slot_id) order by id for update;
  select * into booking from rush.slot_rsvps where slot_id=current_slot.id and application_id=app_row.id for update;
  if booking.id is null and exists(select 1 from rush.slot_rsvps where slot_id=next_slot.id and application_id=app_row.id) then return false; end if;
  if booking.id is null then raise exception 'RSVP missing' using errcode='P0002'; end if;
  if current_slot.id=next_slot.id then return false; end if;
  if current_slot.starts_at<=now() or next_slot.starts_at<=now() or event_row.status<>'PUBLISHED'
    or app_row.status in ('DRAFT','NEEDS_INFO','REJECTED','WITHDRAWN')
    or not exists(select 1 from rush.rush_cycles where id=event_row.cycle_id and status in ('OPEN','IN_PROCESS','DECISION_LOCK'))
    or (event_row.visibility='INVITE' and app_row.status not in ('INVITED','GROUP_CASE','IN_PROCESS','FINAL_REVIEW','OFFERED','WAITLISTED'))
  then raise exception 'slot unavailable' using errcode='55000'; end if;
  select count(*) into taken from rush.slot_rsvps where slot_id=next_slot.id;
  if taken>=next_slot.capacity then raise exception 'slot full' using errcode='55000'; end if;
  update rush.slot_rsvps set slot_id=next_slot.id where id=booking.id;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata) values(actor,event_row.cycle_id,'APPLICANT_RSVP_RESCHEDULED','SlotRsvp',booking.id,jsonb_build_object('fromSlotId',current_slot.id,'toSlotId',next_slot.id,'eventId',event_row.id));
  return true;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."reschedule_my_event_rsvp"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."reschedule_my_event_rsvp"(text, text) FROM PUBLIC;
