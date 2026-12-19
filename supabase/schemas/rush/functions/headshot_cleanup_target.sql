CREATE OR REPLACE FUNCTION rush.headshot_cleanup_target (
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
  join rush.documents d on d.id = j.payload->>'document_id' and d.cycle_id = j.payload->>'cycle_id'
  where j.id = p_job_id and j.kind = 'storage.headshot_cleanup'
    and j.status = 'RUNNING' and j.lease_token = p_lease_token and j.lease_until > now()
    and d.kind = 'HEADSHOT' and d.state in ('REJECTED', 'SUPERSEDED')
    and not exists (select 1 from rush.applications a where a.headshot_storage_path = d.object_path);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."headshot_cleanup_target"(uuid, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."headshot_cleanup_target"(uuid, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.headshot_cleanup_target(uuid, uuid) FROM authenticated;
