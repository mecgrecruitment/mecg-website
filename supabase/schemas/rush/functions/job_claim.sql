CREATE OR REPLACE FUNCTION rush.job_claim (
  p_kind_filter   text[]  DEFAULT NULL::text[],
  p_limit         integer DEFAULT 10,
  p_lease_seconds integer DEFAULT 60
)
  RETURNS SETOF rush.job
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if p_limit is null or p_limit < 1 or p_limit > 200 or p_lease_seconds is null or p_lease_seconds < 1 then
    raise exception 'invalid claim limits' using errcode = '22023';
  end if;

  with exhausted as (
    select j.id from rush.job j
    where j.status = 'RUNNING' and j.lease_until < now() and j.attempts >= j.max_attempts
      and (p_kind_filter is null or j.kind = any (p_kind_filter))
    for update skip locked
  )
  update rush.job j
  set status = 'DEAD', lease_until = null, lease_token = null, finished_at = now(),
      last_error = left(coalesce(j.last_error || '; ', '') || 'lease expired on final attempt', 2000)
  from exhausted e where j.id = e.id;

  return query
  with picked as (
    select j.id from rush.job j
    where ((j.status = 'QUEUED' and j.run_at <= now())
        or (j.status = 'RUNNING' and j.lease_until < now() and j.attempts < j.max_attempts))
      and (p_kind_filter is null or j.kind = any (p_kind_filter))
    order by j.run_at, j.created_at, j.id
    limit p_limit
    for update skip locked
  )
  update rush.job j
  set status = 'RUNNING', attempts = j.attempts + 1,
      lease_until = now() + make_interval(secs => p_lease_seconds),
      lease_token = gen_random_uuid()
  from picked p where j.id = p.id
  returning j.*;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_claim"(text[], integer, integer) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_claim"(text[], integer, integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_claim(text[], integer, integer) FROM authenticated;
