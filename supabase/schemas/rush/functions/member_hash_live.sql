CREATE OR REPLACE FUNCTION rush.member_hash_live (
  target_cycle_id       text,
  target_application_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  cycle_row rush.rush_cycles%rowtype;
  live_stage text;
  presenting jsonb;
  shown text;
  sealed_ids jsonb;
  voting_ids jsonb;
  notes jsonb := '[]'::jsonb;
begin
  if actor is null or not exists (select 1 from rush.profiles p where p.id = actor and p.active) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;

  select c.* into cycle_row
  from rush.memberships m
  join rush.rush_cycles c on c.id = m.cycle_id
  where m.user_id = actor
    and m.active
    and (target_cycle_id is null or m.cycle_id = target_cycle_id)
    and m.role in ('MEMBER', 'BOARD', 'PANEL', 'OWNER', 'RECRUITMENT_COMMITTEE')
    and not (m.role = 'RECRUITMENT_COMMITTEE' and c.status in ('CLOSED', 'ARCHIVED'))
  order by c.created_at desc
  limit 1;
  if cycle_row.id is null then raise exception 'forbidden' using errcode = '42501'; end if;

  -- Only the facilitator's explicitly opened, eligible rows enter the poll.
  -- A presenter cursor alone must never expose an upcoming applicant.
  live_stage := rush.current_hash_stage(cycle_row.id);
  with ballot as (
    select b.*, s.application_id is not null as is_sealed
    from rush.hash_ballot(cycle_row.id) b
    left join rush.hash_ballot_seals s on s.application_id = b.id and s.stage = live_stage
  )
  select
    (select to_jsonb(b) - 'is_sealed' from ballot b where b.id = cycle_row.hash_presenting_application_id),
    (select b.id from ballot b where b.id = coalesce(nullif(target_application_id, ''), cycle_row.hash_presenting_application_id)),
    coalesce(jsonb_agg(id order by id) filter (where is_sealed), '[]'::jsonb),
    coalesce(jsonb_agg(id order by id) filter (where not is_sealed), '[]'::jsonb)
  into presenting, shown, sealed_ids, voting_ids
  from ballot;

  if shown is not null then
    select coalesce(jsonb_agg(jsonb_build_object('source', n.source, 'note', n.note) order by n.position), '[]'::jsonb)
    into notes
    from rush.hash_applicant_notes(shown) with ordinality as n(source, note, position);
  end if;

  return jsonb_build_object(
    'cycleId', cycle_row.id,
    'stage', live_stage,
    'presenting', presenting,
    'applicationId', shown,
    'sealedApplicationIds', sealed_ids,
    'openApplicationIds', voting_ids,
    'notes', notes
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."member_hash_live"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."member_hash_live"(text, text) FROM PUBLIC;
