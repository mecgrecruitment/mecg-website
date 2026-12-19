CREATE OR REPLACE FUNCTION rush.job_fail (
  p_job_id      uuid,
  p_error       text,
  p_retry_after interval DEFAULT '00:01:00'::interval,
  p_lease_token uuid     DEFAULT NULL::uuid
)
  RETURNS rush.job_status
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_status rush.job_status;
begin
  update rush.job j
  set status = case when j.attempts >= j.max_attempts then 'DEAD'::rush.job_status else 'QUEUED'::rush.job_status end,
      run_at = case when j.attempts >= j.max_attempts then j.run_at else now() + coalesce(p_retry_after, interval '1 minute') end,
      lease_until = null, lease_token = null,
      finished_at = case when j.attempts >= j.max_attempts then now() else null end,
      last_error = left(coalesce(p_error, 'unknown error'), 2000)
  where j.id = p_job_id and j.status = 'RUNNING'
    and (p_lease_token is null or j.lease_token = p_lease_token)
  returning j.status into v_status;
  return v_status;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_fail"(uuid, text, interval, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_fail"(uuid, text, interval, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_fail(uuid, text, interval, uuid) FROM authenticated;
