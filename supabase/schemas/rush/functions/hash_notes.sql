CREATE OR REPLACE FUNCTION rush.hash_notes (
  target_cycle_id text
)
  RETURNS TABLE (
    application_id text,
    note           text
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  open_stage text;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.has_cycle_role(
    target_cycle_id,
    array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]
  ) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  if not rush.has_cycle_role(target_cycle_id, array['BOARD', 'OWNER']::rush.member_role[]) then return; end if;
  -- No open vote is an empty list, not an error: the board's decision page
  -- reads this on every load, including the weeks when nothing is open.
  open_stage := rush.current_hash_stage(target_cycle_id);
  if open_stage is null then return; end if;

  -- No voter_id, and no created_at: an ordered-by-time list of notes could be
  -- lined up against the audit log's HASH_VOTE_CAST timestamps to re-attribute
  -- them. Ordering by a hash of the row id breaks that correlation.
  return query
  select v.application_id, v.note
  from rush.hash_votes v
  join rush.hash_ballot_seals s on s.application_id = v.application_id and s.stage = v.stage and s.revealed_at is not null
  where v.cycle_id = target_cycle_id
    and v.stage = open_stage
    and char_length(trim(v.note)) > 0
    and not exists (
      select 1 from rush.conflict_declarations cd
      where cd.application_id = v.application_id and cd.declarer_id = rush.actor_id()
    )
  order by v.application_id, extensions.digest(v.id, 'sha256');
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."hash_notes"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."hash_notes"(text) FROM PUBLIC;
