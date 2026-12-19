CREATE OR REPLACE FUNCTION rush.confirm_resume_removal (
  target_path text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'resumes' and o.name = target_path)
     or exists (select 1 from rush.applications a where a.resume_storage_path = target_path) then
    return false;
  end if;
  update rush.application_documents d set status = 'DELETED', deleted_at = now()
  where d.object_path = target_path and d.status in ('REJECTED', 'SUPERSEDED')
    and rush.resume_cleanup_due(d.created_at) <= now()
    and split_part(d.object_path, '/', 3) = d.id || '.pdf';
  return found or exists (
    select 1 from rush.application_documents d where d.object_path = target_path
      and d.status = 'DELETED' and split_part(d.object_path, '/', 3) = d.id || '.pdf'
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."confirm_resume_removal"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."confirm_resume_removal"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.confirm_resume_removal(text) FROM authenticated;
