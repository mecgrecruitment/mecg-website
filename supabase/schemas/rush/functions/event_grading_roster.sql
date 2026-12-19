CREATE OR REPLACE FUNCTION rush.event_grading_roster (
  target_event_id text
)
  RETURNS TABLE (
    application_id text,
    applicant_name text,
    impression_id  text,
    score          integer,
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
    raise exception 'grading unavailable' using errcode = '42501';
  end if;
  if now() not between event_row.checkin_opens_at and event_row.checkin_closes_at + interval '4 hours' then
    raise exception 'grading is closed' using errcode = '42501';
  end if;
  if not exists (select 1 from rush.member_checkins mc where mc.member_id = actor and mc.event_id = target_event_id) then
    raise exception 'check in to this event first' using errcode = '42501';
  end if;
  return query
  select a.id, p.name, i.id, i.score, i.tags, i.note
  from rush.checkins c
  join rush.pnms p on p.id = c.pnm_id
  join rush.applications a on a.pnm_id = c.pnm_id and a.cycle_id = event_row.cycle_id
  left join rush.event_impressions i
    on i.event_id = target_event_id and i.application_id = a.id and i.member_id = actor
  where c.event_id = target_event_id
    and a.status not in ('DRAFT', 'WITHDRAWN')
    and not exists (
      select 1 from rush.conflict_declarations cd
      where cd.application_id = a.id and cd.declarer_id = actor
    )
  order by p.name;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."event_grading_roster"(text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."event_grading_roster"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.event_grading_roster(text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.event_grading_roster(text) FROM service_role;
