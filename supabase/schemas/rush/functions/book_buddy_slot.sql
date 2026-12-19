CREATE OR REPLACE FUNCTION rush.book_buddy_slot (
  target_slot_id text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id(); slot rush.buddy_slots%rowtype; app_row rush.applications%rowtype; result_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode='42501'; end if;
  select s.* into slot from rush.buddy_slots s where s.id=target_slot_id for update;
  if slot.id is null then raise exception 'slot missing' using errcode='P0002'; end if;
  select a.* into app_row from rush.applications a join rush.pnms p on p.id=a.pnm_id where p.auth_user_id=actor and a.cycle_id=slot.cycle_id;
  if app_row.id is null or app_row.status in ('DRAFT','NEEDS_INFO','REJECTED','WITHDRAWN') then raise exception 'eligible application required' using errcode='42501'; end if;
  if slot.starts_at<=now() or not exists (select 1 from rush.rush_cycles c where c.id=slot.cycle_id and c.status in ('OPEN','IN_PROCESS','DECISION_LOCK')) then raise exception 'slot unavailable' using errcode='55000'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('buddy:'||app_row.id||':'||slot.cycle_id,0));
  select b.id into result_id from rush.buddy_bookings b where b.slot_id=slot.id and b.application_id=app_row.id;
  if result_id is not null then return result_id; end if;
  if exists (select 1 from rush.buddy_bookings b join rush.buddy_slots booked on booked.id=b.slot_id where b.application_id=app_row.id and booked.cycle_id=slot.cycle_id) then raise exception 'buddy meeting already booked' using errcode='55000'; end if;
  if exists (select 1 from rush.buddy_bookings b where b.slot_id=slot.id) then raise exception 'slot taken' using errcode='55000'; end if;
  insert into rush.buddy_bookings (slot_id,application_id) values (slot.id,app_row.id) returning id into result_id;
  return result_id;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."book_buddy_slot"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."book_buddy_slot"(text) FROM PUBLIC;
