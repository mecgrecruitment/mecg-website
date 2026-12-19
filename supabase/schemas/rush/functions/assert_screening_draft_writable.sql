CREATE OR REPLACE FUNCTION rush.assert_screening_draft_writable (
  target_assignment_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare context record;
begin
  -- Caller already holds the assignment lock; take current lifecycle/deadline
  -- after waiting, rather than a request-start timestamp.
  select b.status,r.closes_at into context from rush.screening_assignments a
    join rush.screening_packets p on p.id=a.packet_id join rush.screening_batches b on b.id=p.batch_id
    join rush.rubrics rubric on rubric.id=b.rubric_id join rush.rounds r on r.id=rubric.round_id
    where a.id=target_assignment_id for share of b,r;
  if context.status<>'PUBLISHED' or (context.closes_at is not null and context.closes_at<clock_timestamp()) then
    raise exception 'assignment closed' using errcode='55000';
  end if;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."assert_screening_draft_writable"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."assert_screening_draft_writable"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.assert_screening_draft_writable(text) FROM authenticated;
