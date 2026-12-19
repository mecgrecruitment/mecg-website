CREATE OR REPLACE FUNCTION rush.claim_membership_allowlist (
  target_user_id  uuid,
  candidate_email text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  entry rush.membership_allowlist;
  resolved_cycle_id text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;

  select * into entry
  from rush.membership_allowlist a
  where a.email = lower(btrim(candidate_email)) and a.claimed_at is null
  for update;
  if not found then
    return;
  end if;

  -- Exactly one cycle is non-terminal at a time, enforced by
  -- rush_cycles_one_non_terminal_idx, so this subquery cannot return two rows.
  resolved_cycle_id := coalesce(entry.cycle_id, (
    select c.id from rush.rush_cycles c
    where c.status in ('DRAFT', 'OPEN', 'IN_PROCESS', 'DECISION_LOCK')
  ));
  -- No live cycle means there is nothing to be a member of. Return without
  -- claiming so the row stays available for the next attempt.
  if resolved_cycle_id is null then
    return;
  end if;

  insert into rush.memberships (user_id, cycle_id, role, active, revoked_at)
  values (target_user_id, resolved_cycle_id, entry.role, true, null)
  on conflict (user_id, cycle_id, role) do update set active = true, revoked_at = null;

  update rush.membership_allowlist
  set claimed_at = now(), claimed_by = target_user_id
  where email = entry.email;

  -- The claimer is recorded as the actor because no human ran this; the
  -- ALLOWLIST source distinguishes it from a self grant, which
  -- rush.grant_membership refuses outright.
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (
    target_user_id, resolved_cycle_id, 'MEMBERSHIP_GRANTED', 'Profile', target_user_id::text,
    jsonb_build_object('role', entry.role, 'source', 'ALLOWLIST')
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."claim_membership_allowlist"(uuid, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."claim_membership_allowlist"(uuid, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.claim_membership_allowlist(uuid, text) FROM authenticated;
