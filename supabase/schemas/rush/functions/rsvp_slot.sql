CREATE OR REPLACE FUNCTION rush.rsvp_slot (
  target_slot_id text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id(); slot rush.event_slots%rowtype; event_row rush.events%rowtype; app_row rush.applications%rowtype; taken integer; result_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode='42501'; end if;
  select s.* into slot from rush.event_slots s where s.id=target_slot_id for update;
  if slot.id is null then raise exception 'slot missing' using errcode='P0002'; end if;
  select e.* into event_row from rush.events e where e.id=slot.event_id;
  select a.* into app_row from rush.applications a join rush.pnms p on p.id=a.pnm_id where p.auth_user_id=actor and a.cycle_id=event_row.cycle_id;
  if app_row.id is null or app_row.status in ('DRAFT','NEEDS_INFO','REJECTED','WITHDRAWN') then raise exception 'eligible application required' using errcode='42501'; end if;
  if event_row.status<>'PUBLISHED' or event_row.visibility='INTERNAL' or slot.starts_at<=now()
    or not exists (select 1 from rush.rush_cycles c where c.id=event_row.cycle_id and c.status in ('OPEN','IN_PROCESS','DECISION_LOCK'))
    or (event_row.visibility='INVITE' and app_row.status not in ('INVITED','GROUP_CASE','IN_PROCESS','FINAL_REVIEW','OFFERED','WAITLISTED')) then raise exception 'slot unavailable' using errcode='55000'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rsvp:'||app_row.id||':'||event_row.id,0));
  select r.id into result_id from rush.slot_rsvps r where r.slot_id=slot.id and r.application_id=app_row.id;
  if result_id is not null then return result_id; end if;
  if exists (select 1 from rush.slot_rsvps r join rush.event_slots booked on booked.id=r.slot_id where r.application_id=app_row.id and booked.event_id=event_row.id) then raise exception 'event already booked' using errcode='55000'; end if;
  select count(*) into taken from rush.slot_rsvps r where r.slot_id=slot.id;
  if taken>=slot.capacity then raise exception 'slot full' using errcode='55000'; end if;
  insert into rush.slot_rsvps (slot_id,application_id) values (slot.id,app_row.id) returning id into result_id;
  return result_id;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."rsvp_slot"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."rsvp_slot"(text) FROM PUBLIC;
