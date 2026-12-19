CREATE OR REPLACE FUNCTION rush.cancel_my_buddy_booking (
  target_slot_id text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid:=rush.actor_id(); slot rush.buddy_slots%rowtype; app_id text; deleted_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode='42501'; end if;
  select * into slot from rush.buddy_slots where id=target_slot_id for update;
  if slot.id is null then raise exception 'slot missing' using errcode='P0002'; end if;
  select a.id into app_id from rush.applications a join rush.pnms p on p.id=a.pnm_id where p.auth_user_id=actor and a.cycle_id=slot.cycle_id;
  if app_id is null then raise exception 'forbidden' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('buddy:'||app_id||':'||slot.cycle_id,0));
  delete from rush.buddy_bookings where slot_id=slot.id and application_id=app_id returning id into deleted_id;
  if deleted_id is null then return false; end if;
  if slot.starts_at<=now() then raise exception 'past member chat cannot be cancelled' using errcode='55000'; end if;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata) values(actor,slot.cycle_id,'APPLICANT_BUDDY_CANCELLED','BuddyBooking',deleted_id,jsonb_build_object('slotId',slot.id));
  return true;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."cancel_my_buddy_booking"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cancel_my_buddy_booking"(text) FROM PUBLIC;
