CREATE OR REPLACE FUNCTION rush.actor_cycles_with_capability (
  capability text
)
  RETURNS SETOF text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  ROWS 8
  SET search_path TO ''
  AS $function$
  select m.cycle_id
  from rush.memberships m
  join rush.profiles p on p.id = m.user_id
  join rush.rush_cycles c on c.id = m.cycle_id
  where m.user_id = (select rush.actor_id())
    and m.active
    and p.active
    and (
      m.role in ('BOARD', 'OWNER')
      or (
        m.role::text = 'RECRUITMENT_COMMITTEE'
        and c.status not in ('CLOSED', 'ARCHIVED')
        and capability in ('APPLICANT_OPERATIONS', 'SCREENING_ADMINISTRATION', 'EVENTS', 'CASE_GROUPS', 'CANDIDATE_ACCESS', 'AUDIT_READ')
      )
    );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_cycles_with_capability"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_cycles_with_capability"(text) FROM PUBLIC;
