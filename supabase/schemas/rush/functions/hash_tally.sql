CREATE OR REPLACE FUNCTION rush.hash_tally (
  target_cycle_id text
)
  RETURNS TABLE (
    application_id text,
    yes_count      integer,
    no_count       integer,
    unsure_count   integer,
    total_votes    integer,
    quorum         integer,
    outcome        text
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  cycle_quorum int;
  open_stage text;
  rule record;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  -- Board only. `grant execute ... to authenticated` means any member could
  -- call this straight from a browser console, and a live running count is
  -- exactly what a secret ballot must not expose: seeing an applicant sitting
  -- at 3 yes / 9 no tells you how to vote. Members read the quorum they need
  -- from rush.rush_cycles.hash_quorum instead, which carries no counts.
  if not rush.has_cycle_role(
    target_cycle_id,
    array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]
  ) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  select c.hash_quorum into cycle_quorum from rush.rush_cycles c where c.id = target_cycle_id;
  if cycle_quorum is null then raise exception 'cycle missing' using errcode = 'P0002'; end if;
  -- No open vote is an empty list, not an error: the board's decision page
  -- reads this on every load, including the weeks when nothing is open.
  open_stage := rush.current_hash_stage(target_cycle_id);
  if open_stage is null then return; end if;
  select * into rule from rush.hash_stage_rule(open_stage);

  return query
  select a.id,
    case when s.revealed_at is not null then s.yes_count else 0 end,
    case when s.revealed_at is not null then s.no_count else 0 end,
    case when s.revealed_at is not null then s.unsure_count else 0 end,
    coalesce(s.yes_count + s.no_count + s.unsure_count, count(v.id)::int),
    coalesce(s.quorum, cycle_quorum),
    case
      when s.application_id is null then case when o.application_id is null then 'WAITING' else 'BLIND' end
      when s.revealed_at is null then 'SEALED'
      when rush.hash_passes(s.yes_count, s.yes_count + s.no_count + s.unsure_count) then 'OFFER'
      else 'REJECT'
    end
  from rush.applications a
  left join rush.hash_ballot_seals s on s.application_id = a.id and s.stage = open_stage
  left join rush.hash_ballot_openings o on o.application_id = a.id and o.stage = open_stage
  left join rush.hash_votes v on o.application_id is not null and s.application_id is null and v.application_id = a.id and v.stage = open_stage
  where a.cycle_id = target_cycle_id
    and a.status not in ('DRAFT', 'WITHDRAWN')
    and (s.revealed_at is not null or (
      a.status = any(rule.ballot_statuses)
      and a.status not in ('REJECTED', 'OFFERED', 'WAITLISTED')
      and not exists (
        select 1 from rush.decisions d where d.application_id = a.id
        and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
      )
    ))
    and not exists (
      select 1 from rush.conflict_declarations cd
      where cd.application_id = a.id and cd.declarer_id = rush.actor_id()
    )
  group by a.id, o.application_id, s.application_id, s.quorum, s.yes_count, s.no_count, s.unsure_count, s.revealed_at
  order by a.id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."hash_tally"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."hash_tally"(text) FROM PUBLIC;
