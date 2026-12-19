CREATE OR REPLACE FUNCTION rush.actor_active_screening_reviewer_cycles()
  RETURNS SETOF text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  ROWS 4
  SET search_path TO ''
  AS $function$
  select distinct b.cycle_id
  from rush.screening_reviewers sr
  join rush.screening_batches b on b.id = sr.batch_id
  where sr.reviewer_id = (select rush.actor_id())
    and sr.active
    and b.status = 'PUBLISHED'
    and rush.is_eligible_screening_reviewer(b.cycle_id, (select rush.actor_id()));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_active_screening_reviewer_cycles"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_active_screening_reviewer_cycles"() FROM PUBLIC;
