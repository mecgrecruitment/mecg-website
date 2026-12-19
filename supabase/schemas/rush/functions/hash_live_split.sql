CREATE OR REPLACE FUNCTION rush.hash_live_split (
  target_cycle_id       text,
  target_application_id text,
  expected_stage        text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if rush.can_view_hash_live_split(target_cycle_id) is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Match the BLIND branch of hash_tally for one applicant. Calling the full
  -- room aggregate here would recount every other ballot on each refresh.
  -- STABLE keeps the gates and vote counts on the same statement snapshot.
  if expected_stage is null or rush.current_hash_stage(target_cycle_id) is distinct from expected_stage then
    return null;
  end if;
  if not exists (
    select 1
    from rush.applications a
    join rush.hash_ballot_openings o on o.application_id = a.id and o.stage = expected_stage
    cross join rush.hash_stage_rule(expected_stage) r
    where a.id = target_application_id and a.cycle_id = target_cycle_id
      and a.status = any(r.ballot_statuses)
      and a.status not in ('DRAFT','WITHDRAWN','REJECTED','OFFERED','WAITLISTED')
      and not exists (select 1 from rush.hash_ballot_seals s where s.application_id = a.id and s.stage = o.stage)
      and not exists (
        select 1 from rush.conflict_declarations cd
        where cd.application_id = a.id and cd.declarer_id = rush.actor_id()
      )
      and not exists (
        select 1 from rush.decisions d where d.application_id = a.id
          and d.status in ('PENDING','APPROVED','LOCKED','RELEASED')
      )
  ) then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'cycleId', target_cycle_id, 'applicationId', target_application_id, 'stage', expected_stage,
      'yes', count(*) filter (where v.vote = 'YES'),
      'unsure', count(*) filter (where v.vote = 'UNSURE'),
      'no', count(*) filter (where v.vote = 'NO'), 'total', count(*)
    )
    from rush.hash_votes v
    where v.cycle_id = target_cycle_id and v.application_id = target_application_id and v.stage = expected_stage
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."hash_live_split"(text, text, text) TO "authenticated", "postgres";

REVOKE ALL ON FUNCTION "rush"."hash_live_split"(text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.hash_live_split(text, text, text) FROM service_role;
