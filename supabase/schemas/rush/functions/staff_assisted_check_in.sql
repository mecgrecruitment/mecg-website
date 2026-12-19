CREATE OR REPLACE FUNCTION rush.staff_assisted_check_in (
  target_event_id      text,
  applicant_identifier text,
  reason_code          text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  event_row rush.events%rowtype;
  pnm_ids text[];
  applicant_pnm_id text;
  application_row rush.applications%rowtype;
  normalized_identifier text := lower(trim(applicant_identifier));
  checkin_row rush.checkins%rowtype;
  was_duplicate boolean := false;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if normalized_identifier is null or char_length(normalized_identifier) not between 2 and 254
    or reason_code is null
    or reason_code not in ('NO_CAMERA', 'CONNECTIVITY_FAILURE', 'QR_FAILURE', 'SIGN_IN_UNAVAILABLE', 'ACCESSIBILITY_SUPPORT')
  then raise exception 'invalid assisted check-in details' using errcode = '22023'; end if;

  select * into event_row from rush.events where id = target_event_id for update;
  if event_row.id is null then raise exception 'event missing' using errcode = 'P0002'; end if;
  if event_row.cycle_id is null or not rush.has_cycle_capability(event_row.cycle_id, 'APPLICANT_OPERATIONS') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if event_row.status <> 'PUBLISHED'
    or now() not between event_row.checkin_opens_at and event_row.checkin_closes_at
    or exists (select 1 from rush.rush_cycles c where c.id = event_row.cycle_id and c.status in ('CLOSED', 'ARCHIVED'))
  then raise exception 'check-in unavailable' using errcode = '55000'; end if;

  select array_agg(distinct matches.pnm_id) into pnm_ids
  from (
    select p.id as pnm_id
    from rush.pnms p
    where lower(p.normalized_contact) = normalized_identifier
      or lower(coalesce(p.uniqname, '')) = normalized_identifier
    union
    select a.pnm_id
    from rush.applications a
    join rush.screening_packets sp on sp.application_id = a.id
    join rush.screening_batches sb on sb.id = sp.batch_id and sb.cycle_id = a.cycle_id
    where a.cycle_id = event_row.cycle_id
      and a.status <> 'WITHDRAWN'
      and lower(sp.candidate_code) = normalized_identifier
  ) matches;

  if coalesce(array_length(pnm_ids, 1), 0) = 0 then
    raise exception 'applicant missing' using errcode = 'P0002';
  end if;
  if array_length(pnm_ids, 1) <> 1 then
    raise exception 'ambiguous applicant identifier' using errcode = '22023';
  end if;
  applicant_pnm_id := pnm_ids[1];

  -- A withdrawal is a decision to stop being processed in this cycle, so it
  -- still blocks attendance. Having no application at all does not.
  select * into application_row from rush.applications
  where pnm_id = applicant_pnm_id and cycle_id = event_row.cycle_id for update;
  if application_row.id is not null and application_row.status = 'WITHDRAWN' then
    raise exception 'applicant missing' using errcode = 'P0002';
  end if;

  select * into checkin_row from rush.checkins
  where pnm_id = applicant_pnm_id and event_id = event_row.id
  for update;
  if checkin_row.id is not null then
    was_duplicate := true;
  else
    insert into rush.checkins (pnm_id, event_id, checkin_method, checked_in_by, reason_code)
    values (applicant_pnm_id, event_row.id, 'STAFF_ASSISTED', actor, reason_code)
    returning * into checkin_row;

    insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
    values (
      actor,
      event_row.cycle_id,
      'APPLICANT_STAFF_ASSISTED_CHECKIN',
      'Checkin',
      checkin_row.id,
      jsonb_build_object('applicationId', application_row.id, 'method', 'STAFF_ASSISTED', 'reasonCode', reason_code)
    );
  end if;

  return jsonb_build_object(
    'checkinId', checkin_row.id,
    'applicationId', application_row.id,
    'duplicate', was_duplicate
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."staff_assisted_check_in"(text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."staff_assisted_check_in"(text, text, text) FROM PUBLIC;
