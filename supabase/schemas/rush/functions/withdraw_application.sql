CREATE OR REPLACE FUNCTION rush.withdraw_application (
  target_application_id text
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

  select * into app_row from rush.applications a
  where a.id = target_application_id for update;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;

  if not exists (
    select 1 from rush.pnms p
    where p.id = app_row.pnm_id and p.auth_user_id = actor
  ) then raise exception 'forbidden' using errcode = '42501'; end if;

  -- A DRAFT was never submitted, so there is nothing to withdraw from; the
  -- applicant can simply not finish it. The rest are already final.
  if app_row.status in ('DRAFT', 'WITHDRAWN', 'REJECTED') then
    raise exception 'application cannot be withdrawn' using errcode = '55000';
  end if;

  update rush.applications a
  set status = 'WITHDRAWN', updated_at = now()
  where a.id = app_row.id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, app_row.cycle_id, 'APPLICATION_WITHDRAWN', 'Application', app_row.id,
          jsonb_build_object('previousStatus', app_row.status));
  return true;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."withdraw_application"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."withdraw_application"(text) FROM PUBLIC;
