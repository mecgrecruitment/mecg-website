CREATE OR REPLACE FUNCTION rush.export_attendance (
  target_cycle_id text
)
  RETURNS TABLE (
    applicant_code  text,
    name            text,
    status          rush.application_status,
    events_attended bigint
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if not rush.has_cycle_role(target_cycle_id,array['BOARD','OWNER']::rush.member_role[]) then raise exception 'forbidden' using errcode='42501'; end if;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(rush.actor_id(),target_cycle_id,'ATTENDANCE_EXPORTED','RushCycle',target_cycle_id);
  return query select a.id,p.name,a.status,count(c.id) from rush.applications a join rush.pnms p on p.id=a.pnm_id
    left join rush.events e on e.cycle_id=target_cycle_id
    left join rush.checkins c on c.pnm_id=p.id and c.event_id=e.id
    where a.cycle_id=target_cycle_id group by a.id,p.name,a.status order by p.name;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."export_attendance"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."export_attendance"(text) FROM PUBLIC;
