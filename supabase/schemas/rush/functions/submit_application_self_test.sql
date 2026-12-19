CREATE OR REPLACE FUNCTION rush.submit_application_self_test (
  applicant_name    text,
  applicant_contact text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  cycle_id text;
  resume_path text;
  result jsonb;
  application_id text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if actor is null or applicant_contact <> ('workflow-' || actor::text || '@example.invalid') then
    raise exception 'workflow self-test only' using errcode = '42501';
  end if;
  select id into cycle_id from rush.rush_cycles
  where status = 'OPEN' and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at >= now())
  order by created_at desc limit 1;
  if cycle_id is null then raise exception 'applications are not open' using errcode = '55000'; end if;

  result := rush.save_application_draft_v2(jsonb_build_object(
    'name', applicant_name,
    'classYear', 'JUNIOR',
    'major', 'Self Test',
    'uniqname', 'w' || substr(replace(actor::text, '-', ''), 1, 15),
    'college', 'Other',
    'answers', '{}'::jsonb
  ), null, gen_random_uuid(), cycle_id);
  select a.id into application_id from rush.applications a join rush.pnms p on p.id = a.pnm_id where p.auth_user_id = actor and a.draft_revision = (result->>'revision')::uuid;
  resume_path := actor::text || '/' || cycle_id || '/resume.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('resumes', resume_path, actor::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 1));
  insert into rush.application_documents (
    application_id, owner_user_id, cycle_id, object_path, original_filename, declared_size,
    verified_size, page_count, sha256, status, ready_at
  ) values (
    application_id, actor, cycle_id, resume_path, 'workflow-resume.pdf', 1,
    1, 1, repeat('0', 64), 'READY', now()
  );

  result := rush.submit_application_v2(
    (select a.draft_revision from rush.applications a where a.id = application_id), cycle_id,
    applicant_name,
    applicant_contact,
    null,
    null,
    'JUNIOR',
    'Self Test',
    null,
    resume_path,
    '{}'::jsonb,
    true,
    'w' || substr(replace(actor::text, '-', ''), 1, 15),
    'Other',
    null,
    null
  );
  return result ->> 'applicationId';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_application_self_test"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_application_self_test"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.submit_application_self_test(text, text) FROM authenticated;
