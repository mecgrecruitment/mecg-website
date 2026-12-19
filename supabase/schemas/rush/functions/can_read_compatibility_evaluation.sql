CREATE OR REPLACE FUNCTION rush.can_read_compatibility_evaluation (
  target_assignment_id text,
  author               uuid,
  assessment_status    rush.evaluation_status
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select pg_has_role(current_user, 'service_role', 'USAGE') or author = (select rush.actor_id()) or (
    assessment_status = 'LOCKED' and exists (
      select 1 from rush.evaluation_assignments a
      join rush.rounds r on r.id = a.round_id
      where a.id = target_assignment_id and rush.peer_scores_released(r.status)
        and r.cycle_id in (select rush.actor_cycles_with_role(array['PANEL', 'OWNER']::rush.member_role[]))
        and not coalesce(a.application_id in (select rush.actor_conflicted_application_ids()), false)
    )
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."can_read_compatibility_evaluation"(text, uuid, rush.evaluation_status) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."can_read_compatibility_evaluation"(text, uuid, rush.evaluation_status) FROM PUBLIC;
