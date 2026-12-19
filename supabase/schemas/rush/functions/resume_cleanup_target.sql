CREATE OR REPLACE FUNCTION rush.resume_cleanup_target (
  p_job_id      uuid,
  p_lease_token uuid
)
  RETURNS text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select d.object_path
  from rush.job j
  join rush.application_documents d on d.id = j.payload->>'document_id' and d.cycle_id = j.payload->>'cycle_id'
  where j.id = p_job_id and j.kind = 'storage.resume_cleanup'
    and j.status = 'RUNNING' and j.lease_token = p_lease_token and j.lease_until > now()
    and d.status in ('REJECTED', 'SUPERSEDED') and rush.resume_cleanup_due(d.created_at) <= now()
    and split_part(d.object_path, '/', 3) = d.id || '.pdf'
    and not exists (select 1 from rush.applications a where a.resume_storage_path = d.object_path);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."resume_cleanup_target"(uuid, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."resume_cleanup_target"(uuid, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.resume_cleanup_target(uuid, uuid) FROM authenticated;
