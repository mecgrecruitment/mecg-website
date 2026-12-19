CREATE OR REPLACE FUNCTION rush.set_offer_deadline (
  target_application_id text,
  expires_at            timestamp with time zone
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into app_row from rush.applications where id = target_application_id for update;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(app_row.cycle_id, array['PANEL','OWNER']::rush.member_role[]) then
    raise exception 'panel role required' using errcode = '42501';
  end if;
  if app_row.status <> 'OFFERED' or not exists (
    select 1 from rush.decisions d
    where d.application_id = app_row.id
      and d.cycle_id = app_row.cycle_id
      and d.outcome = 'OFFER'
      and d.status in ('LOCKED','RELEASED')
  ) then
    raise exception 'active offer decision required' using errcode = '55000';
  end if;
  if expires_at is not null and expires_at <= now() then
    raise exception 'deadline must be in the future' using errcode = '22023';
  end if;
  if app_row.offer_response is not null then
    raise exception 'offer already answered' using errcode = '55000';
  end if;

  update rush.applications a set offer_expires_at = expires_at, updated_at = now()
  where a.id = app_row.id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, app_row.cycle_id, 'OFFER_DEADLINE_SET', 'Application', app_row.id,
          jsonb_build_object('expiresAt', expires_at));
  return true;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_offer_deadline"(text, timestamp WITH time zone) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_offer_deadline"(text, timestamp WITH time zone) FROM PUBLIC;
