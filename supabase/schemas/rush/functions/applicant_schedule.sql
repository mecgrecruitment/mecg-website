CREATE OR REPLACE FUNCTION rush.applicant_schedule()
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  with my_apps as (
    select distinct on (a.cycle_id) a.id,a.cycle_id,a.status from rush.applications a join rush.pnms p on p.id=a.pnm_id
    where p.auth_user_id=rush.actor_id() order by a.cycle_id,a.created_at desc
  )
  select jsonb_build_object(
    'rsvps',coalesce((select jsonb_agg(jsonb_build_object('slotId',s.id,'eventId',e.id,'eventName',e.name,'startsAt',s.starts_at,'endsAt',s.ends_at,'location',e.location) order by s.starts_at)
      from my_apps ma join rush.slot_rsvps r on r.application_id=ma.id join rush.event_slots s on s.id=r.slot_id join rush.events e on e.id=s.event_id),'[]'::jsonb),
    'group',(select jsonb_build_object('name',g.name,'prompt',g.prompt) from my_apps ma join rush.case_group_members m on m.application_id=ma.id join rush.case_groups g on g.id=m.group_id order by g.created_at desc limit 1),
    'buddy',(select jsonb_build_object('slotId',s.id,'cycleId',s.cycle_id,'startsAt',s.starts_at,'endsAt',s.ends_at) from my_apps ma join rush.buddy_bookings b on b.application_id=ma.id join rush.buddy_slots s on s.id=b.slot_id order by s.starts_at desc limit 1),
    'buddies',coalesce((select jsonb_agg(jsonb_build_object('slotId',s.id,'cycleId',s.cycle_id,'startsAt',s.starts_at,'endsAt',s.ends_at) order by s.starts_at) from my_apps ma join rush.buddy_bookings b on b.application_id=ma.id join rush.buddy_slots s on s.id=b.slot_id),'[]'::jsonb),
    'openSlots',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'eventId',e.id,'eventName',e.name,'startsAt',s.starts_at,'endsAt',s.ends_at,'remaining',s.capacity-(select count(*) from rush.slot_rsvps x where x.slot_id=s.id)) order by s.starts_at)
      from my_apps ma join rush.rush_cycles c on c.id=ma.cycle_id join rush.events e on e.cycle_id=ma.cycle_id join rush.event_slots s on s.event_id=e.id
      where ma.status not in ('DRAFT','NEEDS_INFO','REJECTED','WITHDRAWN') and c.status in ('OPEN','IN_PROCESS','DECISION_LOCK') and e.status='PUBLISHED' and e.visibility in ('PUBLIC','INVITE') and s.starts_at>now()
        and (e.visibility='PUBLIC' or ma.status in ('INVITED','GROUP_CASE','IN_PROCESS','FINAL_REVIEW','OFFERED','WAITLISTED'))
        and not exists(select 1 from rush.slot_rsvps own where own.application_id=ma.id and own.slot_id=s.id)
        and (select count(*) from rush.slot_rsvps x where x.slot_id=s.id)<s.capacity),'[]'::jsonb),
    'openBuddy',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'cycleId',s.cycle_id,'startsAt',s.starts_at,'endsAt',s.ends_at) order by s.starts_at)
      from my_apps ma join rush.rush_cycles c on c.id=ma.cycle_id join rush.buddy_slots s on s.cycle_id=ma.cycle_id
      where ma.status not in ('DRAFT','NEEDS_INFO','REJECTED','WITHDRAWN') and c.status in ('OPEN','IN_PROCESS','DECISION_LOCK') and s.starts_at>now()
        and not exists(select 1 from rush.buddy_bookings b where b.slot_id=s.id)),'[]'::jsonb)
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."applicant_schedule"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."applicant_schedule"() FROM PUBLIC;
