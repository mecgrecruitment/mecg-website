CREATE OR REPLACE FUNCTION rush.decision_release_blocker (
  target_decision_id text
)
  RETURNS text
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare d rush.decisions%rowtype; valid_approvals bigint;
begin
  select * into d from rush.decisions where id = target_decision_id;
  if d.id is null then return 'DECISION_MISSING'; end if;
  if not rush.has_cycle_role(d.cycle_id, array['PANEL','OWNER']::rush.member_role[]) then return 'RELEASE_FORBIDDEN'; end if;
  if exists (select 1 from rush.conflict_declarations where application_id=d.application_id and declarer_id=rush.actor_id()) then return 'ACTOR_CONFLICT'; end if;
  if d.status <> 'LOCKED' then return 'DECISION_NOT_LOCKED'; end if;
  if exists(select 1 from rush.applications where id=d.application_id and status='WITHDRAWN') then return 'APPLICATION_WITHDRAWN'; end if;
  if not rush.is_decision_ready(d.application_id) then return 'EVIDENCE_NOT_READY'; end if;
  select count(*) into valid_approvals from rush.decision_approvals da
  join rush.profiles p on p.id=da.approver_id and p.active
  where da.decision_id=d.id
    and exists(select 1 from rush.memberships m where m.user_id=da.approver_id and m.cycle_id=d.cycle_id and m.active and m.role in ('PANEL','OWNER'))
    and not exists(select 1 from rush.conflict_declarations c where c.application_id=d.application_id and c.declarer_id=da.approver_id);
  if valid_approvals < 2 and not d.hash_derived then return 'APPROVALS_REQUIRED'; end if;
  return null;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_release_blocker"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_release_blocker"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_release_blocker(text) FROM authenticated;
