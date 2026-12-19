CREATE OR REPLACE FUNCTION rush.check_in (
  raw_token text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  event_row rush.events%rowtype;
  person_id text;
  inserted_count integer;
  checkin_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into event_row from rush.events
  where checkin_token_digest = encode(extensions.digest(raw_token, 'sha256'), 'hex') for update;
  if event_row.id is null or event_row.status <> 'PUBLISHED' then raise exception 'event not found' using errcode = 'P0002'; end if;
  if now() not between event_row.checkin_opens_at and event_row.checkin_closes_at then
    raise exception 'check-in is closed' using errcode = '42501';
  end if;
  if event_row.cycle_id is not null and exists (
    select 1 from rush.rush_cycles where id = event_row.cycle_id and status in ('CLOSED', 'ARCHIVED')
  ) then raise exception 'event not found' using errcode = 'P0002'; end if;
  if event_row.cycle_id is not null and exists (
    select 1 from rush.memberships where user_id = actor and cycle_id = event_row.cycle_id and active
  ) then
    insert into rush.member_checkins (member_id, event_id) values (actor, event_row.id)
    on conflict (member_id, event_id) do nothing returning id into checkin_id;
    get diagnostics inserted_count = row_count;
    if inserted_count = 1 then
      insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
      values (actor, event_row.cycle_id, 'MEMBER_CHECKED_IN', 'MemberCheckin', checkin_id);
    end if;
    return inserted_count = 0;
  end if;
  person_id := rush.pnm_for_actor(actor);
  insert into rush.checkins (pnm_id, event_id) values (person_id, event_row.id)
  on conflict (pnm_id, event_id) do nothing returning id into checkin_id;
  get diagnostics inserted_count = row_count;
  if inserted_count = 1 then
    insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
    values (actor, event_row.cycle_id, 'APPLICANT_CHECKED_IN', 'Checkin', checkin_id);
  end if;
  return inserted_count = 0;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."check_in"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."check_in"(text) FROM PUBLIC;
