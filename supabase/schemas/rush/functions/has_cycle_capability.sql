CREATE OR REPLACE FUNCTION rush.has_cycle_capability (
  target_cycle_id text,
  capability      text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (select 1 from rush.memberships m join rush.profiles p on p.id=m.user_id join rush.rush_cycles c on c.id=m.cycle_id
    where m.user_id=rush.actor_id() and m.cycle_id=target_cycle_id and m.active and p.active
      and (m.role in ('BOARD','OWNER') or (m.role::text='RECRUITMENT_COMMITTEE' and c.status not in ('CLOSED','ARCHIVED') and capability in
        ('APPLICANT_OPERATIONS','SCREENING_ADMINISTRATION','EVENTS','CASE_GROUPS','CANDIDATE_ACCESS','AUDIT_READ'))));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."has_cycle_capability"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."has_cycle_capability"(text, text) FROM PUBLIC;
