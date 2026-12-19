CREATE OR REPLACE FUNCTION rush.is_enrolled_screening_reviewer (
  target_cycle_id text,
  target_user_id  uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1
    from rush.screening_reviewers sr
    join rush.screening_batches b on b.id = sr.batch_id
    where b.cycle_id = target_cycle_id
      and b.status = 'PUBLISHED'
      and sr.reviewer_id = target_user_id
      and sr.active
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."is_enrolled_screening_reviewer"(text, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."is_enrolled_screening_reviewer"(text, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.is_enrolled_screening_reviewer(text, uuid) FROM authenticated;
