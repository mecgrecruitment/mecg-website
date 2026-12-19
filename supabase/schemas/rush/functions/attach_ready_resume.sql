CREATE OR REPLACE FUNCTION rush.attach_ready_resume()
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_cycle_id text;
  app_row rush.applications%rowtype;
  ready_path text;
  attached_path text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  select id into target_cycle_id
  from rush.rush_cycles
  where status = 'OPEN'
    and (opens_at is null or opens_at <= now())
    and (closes_at is null or closes_at >= now())
  order by created_at desc
  limit 1;
  if target_cycle_id is null then raise exception 'applications are not open' using errcode = '55000'; end if;

  select a.* into app_row
  from rush.applications a
  join rush.pnms p on p.id = a.pnm_id
  where p.auth_user_id = actor and a.cycle_id = target_cycle_id
  for update of a;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  if app_row.status not in ('DRAFT', 'NEEDS_INFO', 'SUBMITTED') then
    raise exception 'application can no longer be edited' using errcode = '55000';
  end if;
  if exists (
    select 1 from rush.screening_packets sp where sp.application_id = app_row.id
  ) then
    raise exception 'review has already started on this application' using errcode = '55000';
  end if;

  select d.object_path into ready_path
  from rush.application_documents d
  where d.owner_user_id = actor
    and d.cycle_id = target_cycle_id
    and d.kind = 'RESUME'
    and d.status = 'READY'
  order by d.ready_at desc nulls last
  limit 1;

  if ready_path is null then
    select d.object_path into attached_path
    from rush.application_documents d
    where d.owner_user_id = actor
      and d.cycle_id = target_cycle_id
      and d.kind = 'RESUME'
      and d.status = 'ATTACHED'
      and d.object_path = app_row.resume_storage_path;
    if attached_path is not null then return attached_path; end if;
    raise exception 'no resume is ready' using errcode = 'P0002';
  end if;

  update rush.applications
  set resume_storage_path = ready_path, updated_at = now()
  where id = app_row.id;

  update rush.application_documents
  set status = 'ATTACHED', application_id = app_row.id
  where object_path = ready_path and status = 'READY';

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (actor, target_cycle_id, 'RESUME_REPLACED', 'Application', app_row.id);
  return ready_path;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."attach_ready_resume"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."attach_ready_resume"() FROM PUBLIC;
