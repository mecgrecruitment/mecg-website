CREATE OR REPLACE FUNCTION rush.stale_pending_resume_uploads (
  older_than interval DEFAULT '01:00:00'::interval
)
  RETURNS TABLE (
    document_id text,
    object_path text
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query
    select d.id, d.object_path
    from rush.application_documents d
    where d.status = 'PENDING' and d.created_at < now() - older_than
    order by d.created_at;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."stale_pending_resume_uploads"(interval) TO "postgres", "service_role";

COMMENT ON FUNCTION "rush"."stale_pending_resume_uploads"(interval) IS 'Work list for the resume prune. Storage removal must go through the Storage API; see /api/maintenance/prune-resumes.';

REVOKE ALL ON FUNCTION "rush"."stale_pending_resume_uploads"(interval) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.stale_pending_resume_uploads(interval) FROM authenticated;
