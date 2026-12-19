CREATE OR REPLACE FUNCTION rush.my_grading_events()
  RETURNS TABLE (
    event_id     text,
    event_name   text,
    starts_at    timestamp with time zone,
    grading_open boolean
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select e.id, e.name, e.starts_at,
    now() between e.checkin_opens_at and e.checkin_closes_at + interval '4 hours'
  from rush.events e
  join rush.member_checkins mc on mc.event_id = e.id and mc.member_id = rush.actor_id()
  join rush.rush_cycles c on c.id = e.cycle_id and c.status not in ('CLOSED', 'ARCHIVED')
  where e.member_grading and e.status = 'PUBLISHED'
    and now() <= e.checkin_closes_at + interval '4 hours'
  order by e.starts_at;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_grading_events"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_grading_events"() FROM PUBLIC;
