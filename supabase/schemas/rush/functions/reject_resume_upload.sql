CREATE OR REPLACE FUNCTION rush.reject_resume_upload (
  target_document_id text,
  rejection          text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_document rush.application_documents%rowtype;
begin
  select * into target_document
  from rush.application_documents
  where id = target_document_id
  for update;
  if actor is null or target_document.id is null or target_document.owner_user_id <> actor then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if target_document.status <> 'PENDING' then
    raise exception 'upload is not pending' using errcode = '55000';
  end if;
  update rush.application_documents
  set status = 'REJECTED', rejection_reason = left(coalesce(nullif(trim(rejection), ''), 'invalid PDF'), 240)
  where id = target_document.id;
  return target_document.object_path;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."reject_resume_upload"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."reject_resume_upload"(text, text) FROM PUBLIC;
