CREATE OR REPLACE FUNCTION rush.my_member_record (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object(
    'evaluationsSubmitted', (
      select count(*) from rush.evaluations e
      join rush.evaluation_assignments a on a.id = e.assignment_id
      join rush.rounds r on r.id = a.round_id
      where e.evaluator_id = rush.actor_id() and r.cycle_id = target_cycle_id
        and e.status in ('SUBMITTED', 'LOCKED')
    ),
    'assignmentsOpen', (
      select count(*) from rush.evaluation_assignments a
      join rush.rounds r on r.id = a.round_id
      where a.evaluator_id = rush.actor_id() and r.cycle_id = target_cycle_id
        and a.status in ('ASSIGNED', 'IN_PROGRESS')
    ),
    'eventsAttended', (
      select count(*) from rush.member_checkins c
      join rush.events e on e.id = c.event_id
      where c.member_id = rush.actor_id() and e.cycle_id = target_cycle_id
    ),
    'conflictsDeclared', (
      select count(*) from rush.conflict_declarations d
      join rush.applications a on a.id = d.application_id
      where d.declarer_id = rush.actor_id() and a.cycle_id = target_cycle_id
    )
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_member_record"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_member_record"(text) FROM PUBLIC;
