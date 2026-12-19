CREATE OR REPLACE FUNCTION rush.decision_valid_approvals (
  p_decision_id text
)
  RETURNS bigint
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select count(*)
  from rush.decision_approvals da
  join rush.decisions d on d.id = da.decision_id
  join rush.profiles p on p.id = da.approver_id and p.active
  where da.decision_id = p_decision_id
    and exists (select 1 from rush.memberships m
                where m.user_id = da.approver_id and m.cycle_id = d.cycle_id and m.active and m.role in ('PANEL', 'OWNER'))
    and not exists (select 1 from rush.conflict_declarations c
                    where c.application_id = d.application_id and c.declarer_id = da.approver_id);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_valid_approvals"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_valid_approvals"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_valid_approvals(text) FROM authenticated;
