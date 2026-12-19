CREATE OR REPLACE FUNCTION rush.attach_headshot (
  target_path text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_cycle_id text;
  target_application rush.applications%rowtype;
  previous_path text;
  upload_document rush.documents%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  -- The path is server-minted, but this runs on a separate request: re-check
  -- that it is this actor's before writing it to their row.
  if target_path is null or target_path !~ ('^' || actor::text || '/') then
    raise exception 'invalid headshot path' using errcode = '22023';
  end if;

  select id into target_cycle_id
  from rush.rush_cycles
  where status = 'OPEN'
    and (opens_at is null or opens_at <= now())
    and (closes_at is null or closes_at >= now())
  order by created_at desc
  limit 1;
  if target_cycle_id is null then
    raise exception 'applications are not open' using errcode = '55000';
  end if;

  -- Scoped to the same open cycle begin_headshot_upload minted the path for.
  -- Without this a path carrying cycle X could be written onto a row in cycle Y.
  select a.* into target_application
  from rush.applications a
  join rush.pnms p on p.id = a.pnm_id
  where p.auth_user_id = actor
    and a.cycle_id = target_cycle_id
    and a.status in ('DRAFT', 'NEEDS_INFO', 'SUBMITTED')
  for update of a;
  if target_application.id is null then
    raise exception 'save the application before uploading' using errcode = '55000';
  end if;

  if not starts_with(target_path, actor::text || '/' || target_cycle_id || '/') then
    raise exception 'invalid headshot path' using errcode = '22023';
  end if;

  -- The bytes must already be in Storage before the catalogue can validate them.
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'candidate-photos' and name = target_path
  ) then
    raise exception 'headshot upload not found' using errcode = 'P0002';
  end if;

  -- A repeated attach cannot return the current file as a cleanup target.
  if target_application.headshot_storage_path = target_path then
    return jsonb_build_object('previousPath', null);
  end if;

  select d.* into upload_document from rush.documents d
  where d.id = 'headshot:' || target_application.id || ':' || target_path
    and d.kind = 'HEADSHOT' and d.uploader_id = actor and d.cycle_id = target_cycle_id
  for update;
  if upload_document.id is null then
    raise exception 'headshot upload not found' using errcode = 'P0002';
  end if;
  if upload_document.state <> 'UPLOADING' then
    raise exception 'headshot upload is no longer pending' using errcode = '55000';
  end if;

  update rush.documents set state = 'VALIDATED' where id = upload_document.id;
  previous_path := target_application.headshot_storage_path;
  update rush.applications
     set headshot_storage_path = target_path,
         updated_at = now()
   where id = target_application.id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (actor, target_application.cycle_id, 'HEADSHOT_ATTACHED', 'Application', target_application.id);

  return jsonb_build_object('previousPath', previous_path);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."attach_headshot"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."attach_headshot"(text) FROM PUBLIC;
