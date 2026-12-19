CREATE OR REPLACE FUNCTION rush.hash_ballot (
  target_cycle_id text
)
  RETURNS TABLE (
    id         text,
    name       text,
    major      text,
    class_year text
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  open_stage text;
  rule record;
  blind boolean;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  -- No open vote is an empty list, not an error: the board's decision page
  -- reads this on every load, including the weeks when nothing is open.
  open_stage := rush.current_hash_stage(target_cycle_id);
  if open_stage is null then return; end if;
  select * into rule from rush.hash_stage_rule(open_stage);
  if not rush.has_cycle_role(target_cycle_id, rule.voter_roles) then
    raise exception 'membership required' using errcode = '42501';
  end if;

  blind := rush.has_cycle_role(target_cycle_id, array['PANEL']::rush.member_role[])
    and not rush.has_cycle_capability(target_cycle_id, 'CANDIDATE_ACCESS');

  return query
  select a.id,
    case when blind then 'Applicant ' || upper(substr(encode(extensions.digest(a.id, 'sha256'), 'hex'), 1, 6))
         else p.name end,
    case when not blind then p.major end,
    case when not blind then p.class_year::text end
  from rush.applications a
  join rush.hash_ballot_openings o on o.application_id = a.id and o.stage = open_stage
  join rush.pnms p on p.id = a.pnm_id
  where a.cycle_id = target_cycle_id
    and a.status = any(rule.ballot_statuses)
    -- Decided and withdrawn applicants were never on the final ballot and stay
    -- off it; a stage ballot never contains these statuses so the filter costs
    -- nothing, and it holds even if a future enum value widens the FINAL list.
    and a.status not in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
    and not exists (
      select 1 from rush.conflict_declarations cd
      where cd.application_id = a.id and cd.declarer_id = actor
    )
    -- A sealed applicant remains visible for discussion until recording.
    -- member_hash_live separates these read-only rows from votable ones.
    and not exists (
      select 1 from rush.decisions d
      where d.application_id = a.id
        and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
    )
  order by 2, a.id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."hash_ballot"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."hash_ballot"(text) FROM PUBLIC;
