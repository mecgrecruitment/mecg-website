CREATE OR REPLACE FUNCTION rush.finalize_resume_upload (
  target_document_id  text,
  actual_size         integer,
  content_sha256      text,
  detected_page_count integer
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid;
  target_document rush.application_documents%rowtype;
  old_paths jsonb;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden' using errcode = '42501'; end if;
  if actual_size is null or actual_size not between 1 and 10485760
    or content_sha256 !~ '^[0-9a-f]{64}$'
    or detected_page_count is null or detected_page_count not between 1 and 20 then
    raise exception 'invalid document metadata' using errcode = '22023';
  end if;

  select * into target_document
  from rush.application_documents
  where id = target_document_id
  for update;
  if target_document.id is null then raise exception 'document not found' using errcode = 'P0002'; end if;
  actor := target_document.owner_user_id;
  if target_document.status <> 'PENDING' or target_document.created_at < now() - interval '1 hour' then
    raise exception 'upload expired' using errcode = '55000';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'resumes'
      and o.name = target_document.object_path
      and coalesce((o.metadata ->> 'size')::integer, actual_size) = actual_size
  ) then
    raise exception 'uploaded object missing' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(d.object_path), '[]'::jsonb) into old_paths
  from rush.application_documents d
  where d.owner_user_id = actor
    and d.cycle_id = target_document.cycle_id
    and d.kind = 'RESUME'
    and d.status = 'READY'
    and d.id <> target_document.id;

  update rush.application_documents
  set status = 'SUPERSEDED', superseded_at = now()
  where owner_user_id = actor
    and cycle_id = target_document.cycle_id
    and kind = 'RESUME'
    and status = 'READY'
    and id <> target_document.id;

  update rush.application_documents
  set status = 'READY', verified_size = actual_size, sha256 = content_sha256,
      page_count = detected_page_count, ready_at = now(), rejection_reason = null
  where id = target_document.id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (
    actor, target_document.cycle_id, 'RESUME_UPLOAD_READY',
    'ApplicationDocument', target_document.id,
    jsonb_build_object('size', actual_size, 'sha256', content_sha256, 'pageCount', detected_page_count)
  );

  return jsonb_build_object(
    'documentId', target_document.id,
    'path', target_document.object_path,
    'filename', target_document.original_filename,
    'size', actual_size,
    'pageCount', detected_page_count,
    'supersededPaths', old_paths
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."finalize_resume_upload"(text, integer, text, integer) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."finalize_resume_upload"(text, integer, text, integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.finalize_resume_upload(text, integer, text, integer) FROM authenticated;
