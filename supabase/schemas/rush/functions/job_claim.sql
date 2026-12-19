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
declare
  candidate rush.job%rowtype;
  inspected integer := 0;
  leased integer := 0;
  batch_size integer;
  selected integer;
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

  -- Rows that became ineligible must not block a later ready job. Bound how
  -- much stale work one call can discard so it leaves time for delivery.
  loop
    batch_size := least(p_limit - leased, 200 - inspected);
    selected := 0;
    for candidate in
      with picked as materialized (
        select j.*
        from rush.job j
        where ((j.status = 'QUEUED' and j.run_at <= now())
            or (j.status = 'RUNNING' and j.lease_until < now() and j.attempts < j.max_attempts))
          and (p_kind_filter is null or j.kind = any (p_kind_filter))
        order by j.run_at, j.created_at, j.id
        limit batch_size
        for update skip locked
      ), resolved as materialized (
        select p.id, r.mail_payload as payload, r.next_run_at
        from picked p
        cross join lateral rush.materialize_scheduled_reminder(p.payload) r
        where p.kind = 'mail.reminder' and p.payload ? 'subject_id' and not p.payload ? 'email'
        union all
        select p.id, p.payload, null::timestamptz
        from picked p
        where not (p.kind = 'mail.reminder' and p.payload ? 'subject_id' and not p.payload ? 'email')
      ), updated as (
        update rush.job j
        set status = (case when r.payload is not null then 'RUNNING'
                           when r.next_run_at is not null then 'QUEUED' else 'DONE' end)::rush.job_status,
            payload = coalesce(r.payload, j.payload),
            run_at = coalesce(r.next_run_at, j.run_at),
            attempts = j.attempts + case when r.payload is not null then 1 else 0 end,
            lease_until = case when r.payload is not null then now() + make_interval(secs => p_lease_seconds) end,
            lease_token = case when r.payload is not null then gen_random_uuid() end,
            finished_at = case when r.payload is null and r.next_run_at is null then now() end
        from resolved r
        where j.id = r.id
        returning j.*
      )
      select * from updated order by run_at, created_at, id
    loop
      selected := selected + 1;
      if candidate.status = 'RUNNING' then
        leased := leased + 1;
        return next candidate;
      end if;
    end loop;
    inspected := inspected + selected;
    exit when leased = p_limit or inspected = 200 or selected < batch_size;
  end loop;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_claim"(text[], integer, integer) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_claim"(text[], integer, integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_claim(text[], integer, integer) FROM authenticated;
