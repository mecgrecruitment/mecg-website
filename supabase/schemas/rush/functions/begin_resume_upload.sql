CREATE OR REPLACE FUNCTION rush.begin_resume_upload (
  upload_filename text,
  upload_size     integer
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_cycle_id text;
  target_application_id text;
  document_id text := gen_random_uuid()::text;
  object_name text;
  safe_filename text := regexp_replace(trim(upload_filename), '[[:cntrl:]/\\]', '_', 'g');
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if upload_size is null or upload_size not between 1 and 10485760 then
    raise exception 'invalid file size' using errcode = '22023';
  end if;
  if char_length(safe_filename) not between 1 and 255 or safe_filename !~* '\.pdf$' then
    raise exception 'invalid filename' using errcode = '22023';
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

  select a.id into target_application_id
  from rush.applications a
  join rush.pnms p on p.id = a.pnm_id
  where p.auth_user_id = actor
    and a.cycle_id = target_cycle_id
    and a.status in ('DRAFT', 'NEEDS_INFO', 'SUBMITTED')
  for update of a;
  if target_application_id is null then
    raise exception 'save the application before uploading' using errcode = '55000';
  end if;

  if exists (
    select 1 from rush.screening_packets sp
    where sp.application_id = target_application_id
  ) then
    raise exception 'review has already started on this application' using errcode = '55000';
  end if;

  -- Every attempt, including a rejected one, occupies the short abuse window.
  if (
    select count(*) from rush.application_documents d
    where d.owner_user_id = actor
      and d.created_at >= now() - interval '1 hour'
  ) >= 10 then
    raise exception 'upload limit reached' using errcode = '55000';
  end if;

  -- Live documents continue to count for the cycle. Failed, deleted, and
  -- superseded attempts count for one day, then stop consuming the applicant's
  -- replacement allowance. This preserves a rolling abuse bound without
  -- turning ordinary upload failures into a permanent cycle lockout.
  if (
    select count(*) from rush.application_documents d
    where d.owner_user_id = actor
      and d.cycle_id = target_cycle_id
      and (
        d.status in ('READY', 'ATTACHED')
        or d.created_at >= now() - interval '24 hours'
      )
  ) >= 20 then
    raise exception 'replacement limit reached' using errcode = '55000';
  end if;

  object_name := actor::text || '/' || target_cycle_id || '/' || document_id || '.pdf';
  insert into rush.application_documents (
    id, application_id, owner_user_id, cycle_id, object_path, original_filename, declared_size
  ) values (
    document_id, target_application_id, actor, target_cycle_id, object_name, safe_filename, upload_size
  );
  return jsonb_build_object('documentId', document_id, 'path', object_name);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."begin_resume_upload"(text, integer) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."begin_resume_upload"(text, integer) FROM PUBLIC;
