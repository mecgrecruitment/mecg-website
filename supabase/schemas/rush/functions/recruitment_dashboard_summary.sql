CREATE OR REPLACE FUNCTION rush.recruitment_dashboard_summary (
  target_cycle_id text,
  upcoming_at     timestamp with time zone
)
  RETURNS TABLE (
    rounds              jsonb,
    next_event_id       text,
    next_event_capacity bigint,
    next_event_rsvps    bigint,
    referral_count      bigint
  )
  LANGUAGE plpgsql
  STABLE
  SET search_path TO ''
  AS $function$
begin
  if not exists (
    select 1 from rush.rush_cycles cycle
    where cycle.id = target_cycle_id and (
      cycle.id in (select rush.actor_cycles_with_role(array['BOARD','PANEL','OWNER']::rush.member_role[]))
      or (cycle.status not in ('CLOSED', 'ARCHIVED') and cycle.id in (
        select rush.actor_cycles_with_role(array['RECRUITMENT_COMMITTEE']::rush.member_role[])
      ))
    )
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  with progress as (
    select round.id, round.name, round.kind, round.status,
      count(assignment.id) as total,
      count(*) filter (where assignment.status in ('SUBMITTED', 'LOCKED')) as submitted,
      count(*) filter (where assignment.status in ('ASSIGNED', 'IN_PROGRESS')) as open
    from rush.rounds round
    left join rush.evaluation_assignments assignment on assignment.round_id = round.id
    where round.cycle_id = target_cycle_id
    group by round.id
  ),
  next_event as (
    select event.id
    from rush.events event
    where event.cycle_id = target_cycle_id and event.starts_at >= upcoming_at
    order by event.starts_at, event.id
    limit 1
  ), next_slots as (
    select slot.id, slot.capacity
    from rush.event_slots slot join next_event on next_event.id = slot.event_id
  )
  select
    (select coalesce(jsonb_agg(to_jsonb(progress) order by progress.name, progress.id), '[]'::jsonb) from progress),
    (select id from next_event),
    (select coalesce(sum(capacity), 0) from next_slots),
    (select count(*) from rush.slot_rsvps rsvp join next_slots on next_slots.id = rsvp.slot_id),
    (select count(*) from rush.referrals referral where referral.cycle_id = target_cycle_id);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."recruitment_dashboard_summary"(text, timestamp WITH time zone) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."recruitment_dashboard_summary"(text, timestamp WITH time zone) FROM PUBLIC;
