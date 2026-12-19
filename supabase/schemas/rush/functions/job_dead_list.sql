CREATE OR REPLACE FUNCTION rush.job_dead_list (
  p_limit integer DEFAULT 50
)
  RETURNS TABLE (
    id            uuid,
    kind          text,
    cycle_id      text,
    attempts      integer,
    max_attempts  integer,
    error_summary text,
    created_at    timestamp with time zone,
    finished_at   timestamp with time zone
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_service boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if not (v_service or rush.authz_has_any('MANAGE_CYCLE')) then
    raise exception 'board access required' using errcode = '42501';
  end if;
  return query
  select j.id, j.kind, j.payload->>'cycle_id', j.attempts, j.max_attempts,
         rush.job_error_summary(j.last_error), j.created_at, j.finished_at
  from rush.job j
  where j.status = 'DEAD'
    and (v_service
      or (j.payload->>'cycle_id' is not null and rush.authz_has('MANAGE_CYCLE', j.payload->>'cycle_id'))
      or (j.payload->>'cycle_id' is null and rush.is_current_owner()))
  order by j.finished_at desc nulls last, j.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_dead_list"(integer) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_dead_list"(integer) FROM PUBLIC;
