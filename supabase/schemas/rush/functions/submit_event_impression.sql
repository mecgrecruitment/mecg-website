CREATE OR REPLACE FUNCTION rush.submit_event_impression (
  target_event_id       text,
  target_application_id text,
  impression_score      integer,
  impression_tags       text[],
  impression_note       text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  event_row rush.events%rowtype;
  app_row rush.applications%rowtype;
  cleaned_tags text[] := '{}';
  tag text;
  result_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into event_row from rush.events where id = target_event_id;
  if event_row.id is null or event_row.status <> 'PUBLISHED' or not event_row.member_grading
    or event_row.cycle_id is null
  then
    raise exception 'grading unavailable' using errcode = '42501';
  end if;
  if exists (select 1 from rush.rush_cycles where id = event_row.cycle_id and status in ('CLOSED', 'ARCHIVED')) then
    raise exception 'cycle closed' using errcode = '55000';
  end if;
  if now() not between event_row.checkin_opens_at and event_row.checkin_closes_at + interval '4 hours' then
    raise exception 'grading is closed' using errcode = '42501';
  end if;
  if not exists (select 1 from rush.member_checkins where member_id = actor and event_id = target_event_id) then
    raise exception 'check in to this event first' using errcode = '42501';
  end if;
  select * into app_row from rush.applications where id = target_application_id;
  if app_row.id is null or app_row.cycle_id <> event_row.cycle_id or app_row.status in ('DRAFT', 'WITHDRAWN') then
    raise exception 'application missing' using errcode = 'P0002';
  end if;
  if not exists (select 1 from rush.checkins where pnm_id = app_row.pnm_id and event_id = target_event_id) then
    raise exception 'applicant is not checked in to this event' using errcode = '55000';
  end if;
  if exists (
    select 1 from rush.conflict_declarations
    where application_id = target_application_id and declarer_id = actor
  ) then
    raise exception 'conflict declared for this applicant' using errcode = '42501';
  end if;
  if impression_score is null or impression_score not between 1 and 5 then
    raise exception 'invalid score' using errcode = '22023';
  end if;
  if coalesce(array_length(impression_tags, 1), 0) > 6 then
    raise exception 'too many tags' using errcode = '22023';
  end if;
  foreach tag in array coalesce(impression_tags, '{}') loop
    if char_length(trim(tag)) not between 1 and 40 then
      raise exception 'invalid tag' using errcode = '22023';
    end if;
    cleaned_tags := cleaned_tags || trim(tag);
  end loop;
  if char_length(coalesce(impression_note, '')) > 1000 then
    raise exception 'note too long' using errcode = '22023';
  end if;
  insert into rush.event_impressions (event_id, application_id, member_id, score, tags, note)
  values (target_event_id, target_application_id, actor, impression_score, cleaned_tags, coalesce(impression_note, ''))
  on conflict (event_id, application_id, member_id)
  do update set score = excluded.score, tags = excluded.tags, note = excluded.note, updated_at = now()
  returning id into result_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (actor, event_row.cycle_id, 'IMPRESSION_SUBMITTED', 'EventImpression', result_id);
  return result_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_event_impression"(text, text, integer, text[], text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."submit_event_impression"(text, text, integer, text[], text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.submit_event_impression(text, text, integer, text[], text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.submit_event_impression(text, text, integer, text[], text) FROM service_role;
