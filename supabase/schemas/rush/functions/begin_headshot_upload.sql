CREATE OR REPLACE FUNCTION rush.begin_headshot_upload (
  upload_extension text DEFAULT 'webp'::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION "rush"."begin_headshot_upload"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."begin_headshot_upload"(text) FROM PUBLIC;
