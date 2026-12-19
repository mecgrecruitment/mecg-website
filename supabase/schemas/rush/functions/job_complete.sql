CREATE OR REPLACE FUNCTION rush.job_complete (
  p_job_id      uuid,
  p_lease_token uuid DEFAULT NULL::uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  update rush.job
  set status = 'DONE', lease_until = null, lease_token = null, finished_at = now(), last_error = null
  where id = p_job_id and status = 'RUNNING'
    and (p_lease_token is null or lease_token = p_lease_token);
  return found;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_complete"(uuid, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_complete"(uuid, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_complete(uuid, uuid) FROM authenticated;
