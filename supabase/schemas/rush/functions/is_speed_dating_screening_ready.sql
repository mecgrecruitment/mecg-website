CREATE OR REPLACE FUNCTION rush.is_speed_dating_screening_ready (
  target_application_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1
    from rush.applications a
    join rush.screening_packets sp on sp.application_id = a.id
    join rush.screening_batches b on b.id = sp.batch_id
    where a.id = target_application_id
      and b.id = (
        select newest.id
        from rush.screening_batches newest
        where newest.cycle_id = a.cycle_id
        order by newest.created_at desc, newest.id desc
        limit 1
      )
      and b.status = 'FROZEN'
      and b.reviews_per_application = 3
      and (
        select count(*)
        from rush.screening_assignments sa
        join rush.screening_reviewers reviewer
          on reviewer.batch_id = b.id
         and reviewer.reviewer_id = sa.reviewer_id
         and reviewer.active
        join rush.screening_reviews review on review.assignment_id = sa.id
        where sa.packet_id = sp.id
          and sa.status = 'LOCKED'
          and rush.is_eligible_screening_reviewer(a.cycle_id, sa.reviewer_id)
      ) = 3
      and (
        select count(distinct sa.reviewer_id)
        from rush.screening_assignments sa
        join rush.screening_reviews review on review.assignment_id = sa.id
        where sa.packet_id = sp.id and sa.status = 'LOCKED'
      ) = 3
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."is_speed_dating_screening_ready"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."is_speed_dating_screening_ready"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.is_speed_dating_screening_ready(text) FROM authenticated;
