CREATE OR REPLACE FUNCTION rush.event_observation_roster (
  target_event_id text
)
  RETURNS TABLE (
    application_id text,
    applicant_name text,
    observation_id text,
    tags           text[],
    note           text
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  event_row rush.events%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into event_row from rush.events where id = target_event_id;
  if event_row.id is null or event_row.status <> 'PUBLISHED' or not event_row.member_grading
    or event_row.cycle_id is null
    or exists (select 1 from rush.rush_cycles where id = event_row.cycle_id and status in ('CLOSED', 'ARCHIVED'))
  then
    raise exception 'observations unavailable' using errcode = '42501';
  end if;
  if now() not between event_row.checkin_opens_at and event_row.checkin_closes_at + interval '4 hours' then
    raise exception 'observations are closed' using errcode = '42501';
  end if;
  if not exists (
    select 1 from rush.member_checkins mc
    where mc.member_id = actor and mc.event_id = target_event_id
  ) then
    raise exception 'check in to this event first' using errcode = '42501';
  end if;
  return query
  select a.id, p.name, observation.id, observation.tags, observation.note
  from rush.checkins attendance
  join rush.pnms p on p.id = attendance.pnm_id
  join rush.applications a on a.pnm_id = attendance.pnm_id and a.cycle_id = event_row.cycle_id
  left join rush.event_impressions observation
    on observation.event_id = target_event_id
   and observation.application_id = a.id
   and observation.member_id = actor
  where attendance.event_id = target_event_id
    and a.status not in ('DRAFT', 'WITHDRAWN')
    and not exists (
      select 1 from rush.conflict_declarations conflict
      where conflict.application_id = a.id and conflict.declarer_id = actor
    )
  order by p.name;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."event_observation_roster"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."event_observation_roster"(text) FROM PUBLIC;
