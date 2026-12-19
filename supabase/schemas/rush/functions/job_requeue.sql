CREATE OR REPLACE FUNCTION rush.job_requeue (
  p_job_id uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  -- A DEAD job whose payload was scrubbed (see job_drain_record) has nothing left to
  -- run, unless it is a mail job that rebuilds from its ledger row.
  update rush.job
  set status = 'QUEUED', run_at = now(), lease_until = null, lease_token = null, finished_at = null,
      attempts = least(attempts, 22), max_attempts = least(attempts, 22) + 3
  where id = p_job_id and status = 'DEAD'
    and (not (payload ? 'scrubbed') or payload ? 'notification_id');
  return found;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_requeue"(uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_requeue"(uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_requeue(uuid) FROM authenticated;
