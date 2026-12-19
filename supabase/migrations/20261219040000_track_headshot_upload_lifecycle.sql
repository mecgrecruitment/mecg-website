-- Headshot uploads share the document catalogue from reservation through confirmed
-- removal. Existing attached paths and both upload RPC signatures stay available.
begin;

alter table rush.documents add column upload_started_at timestamptz;
create index documents_headshot_uploads_by_application
  on rush.documents(application_id, upload_started_at) where kind = 'HEADSHOT';

CREATE OR REPLACE FUNCTION rush.begin_headshot_upload(upload_extension text DEFAULT 'webp'::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  target_cycle_id text;
  upload_path text;
  target_application rush.applications%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if upload_extension is null or upload_extension not in ('webp', 'jpg') then
    raise exception 'invalid photo format' using errcode = '22023';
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

  -- A first headshot stays available after review starts: the applicant is
  -- being asked for a photo they were never asked for, and refusing it would
  -- leave exactly the people already in the pipeline faceless. Swapping one
  -- out after a packet exists is a different act, and follows the resume rule.
  if target_application.headshot_storage_path is not null
    and exists (
      select 1 from rush.screening_packets sp
      where sp.application_id = target_application.id
    )
  then
    raise exception 'review has already started on this application' using errcode = '55000';
  end if;

  if (
    select count(*) from rush.audit_events e
    where e.actor_id = actor
      and e.action = 'HEADSHOT_ATTACHED'
      and e.created_at >= now() - interval '1 hour'
  ) >= 10 then
    raise exception 'upload limit reached' using errcode = '55000';
  end if;

  if (
    select count(*) from rush.documents d
    where d.kind = 'HEADSHOT' and d.application_id = target_application.id
      and d.upload_started_at >= now() - interval '1 hour'
  ) >= 10 then
    raise exception 'upload limit reached' using errcode = '55000';
  end if;

  upload_path := actor::text || '/' || target_cycle_id || '/' || gen_random_uuid()::text || '.' || upload_extension;
  insert into rush.documents (id, kind, object_path, cycle_id, application_id, uploader_id, state, upload_started_at)
  values ('headshot:' || target_application.id || ':' || upload_path, 'HEADSHOT',
    upload_path, target_cycle_id, target_application.id, actor, 'UPLOADING', now());
  return jsonb_build_object('path', upload_path);
end;
$$;

CREATE OR REPLACE FUNCTION rush.attach_headshot(target_path text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
$$;

-- Retire an unattached upload before deleting it, so a racing attach cannot revive
-- the object. A superseded object is already retired. Both operations belong to
-- the same trusted application server that controls writes to candidate-photos.
create function rush.prepare_headshot_removal(target_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update rush.documents d
  set state = case when d.state = 'UPLOADING' then 'REJECTED' else d.state end
  where d.kind = 'HEADSHOT' and d.object_path = target_path
    and d.state in ('UPLOADING', 'REJECTED', 'SUPERSEDED')
    and not exists (select 1 from rush.applications a where a.headshot_storage_path = target_path);
  return found;
end;
$$;

create function rush.confirm_headshot_removal(target_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'candidate-photos' and o.name = target_path)
     or exists (select 1 from rush.applications a where a.headshot_storage_path = target_path) then
    return false;
  end if;
  update rush.documents d set state = 'PURGED'
  where d.kind = 'HEADSHOT' and d.object_path = target_path and d.state in ('REJECTED', 'SUPERSEDED');
  return found;
end;
$$;

revoke all on function rush.prepare_headshot_removal(text), rush.confirm_headshot_removal(text)
from public, anon, authenticated;
grant execute on function rush.prepare_headshot_removal(text), rush.confirm_headshot_removal(text)
to service_role;

commit;
