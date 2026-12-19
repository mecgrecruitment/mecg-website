CREATE OR REPLACE FUNCTION rush.job_health (
  p_grace interval DEFAULT '00:02:00'::interval
)
  RETURNS TABLE (
    queued             bigint,
    running            bigint,
    overdue            bigint,
    dead               bigint,
    oldest_overdue_age interval,
    last_drain_at      timestamp with time zone,
    last_success_at    timestamp with time zone,
    last_drain_error   text,
    last_success_age   interval
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if not (coalesce(auth.role(), '') = 'service_role' or rush.authz_has_any('MANAGE_CYCLE')) then
    raise exception 'board access required' using errcode = '42501';
  end if;
  -- A signed-in caller counts jobs of the cycles they hold MANAGE_CYCLE in, plus
  -- cycle-less jobs only when they are a current Owner (the same scope as
  -- job_dead_list and cmd_job_retry). The service role sees everything.
  return query
  with scope as (
    select j.* from rush.job j
    where coalesce(auth.role(), '') = 'service_role'
      or (j.payload ->> 'cycle_id' is not null and rush.authz_has('MANAGE_CYCLE', j.payload ->> 'cycle_id'))
      or (j.payload ->> 'cycle_id' is null and rush.is_current_owner())
  )
  select
    count(*) filter (where j.status = 'QUEUED'),
    count(*) filter (where j.status = 'RUNNING'),
    count(*) filter (where (j.status = 'QUEUED' and j.run_at < now() - p_grace)
                       or (j.status = 'RUNNING' and j.lease_until < now())),
    count(*) filter (where j.status = 'DEAD'),
    now() - min(case when j.status = 'QUEUED' and j.run_at < now() - p_grace then j.run_at
                     when j.status = 'RUNNING' and j.lease_until < now() then j.lease_until end),
    (select s.last_run_at from rush.job_drain_state s where s.singleton),
    (select s.last_success_at from rush.job_drain_state s where s.singleton),
    (select s.last_error from rush.job_drain_state s where s.singleton),
    (select now() - s.last_success_at from rush.job_drain_state s where s.singleton)
  from scope j;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_health"(interval) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_health"(interval) FROM PUBLIC;
