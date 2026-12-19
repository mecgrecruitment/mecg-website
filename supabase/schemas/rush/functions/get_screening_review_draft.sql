CREATE OR REPLACE FUNCTION rush.get_screening_review_draft (
  target_assignment_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  draft rush.assessments%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select d.* into draft
  from rush.assessments d
  join rush.screening_assignments a on a.id = d.assignment_id
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  join rush.screening_reviewers sr on sr.batch_id = b.id and sr.reviewer_id = actor and sr.active
  where d.source = 'screening_draft' and d.source_id = target_assignment_id
    and d.reviewer_id = actor
    and a.reviewer_id = actor
    and a.status = 'ASSIGNED'
    and b.status = 'PUBLISHED'
    and d.rubric_id = b.rubric_id
    and rush.is_eligible_screening_reviewer(b.cycle_id, actor);
  if draft.assignment_id is null then return null; end if;
  return jsonb_build_object(
    'ratings', draft.ratings,
    'evidence', draft.evidence,
    'recommendation', draft.recommendation,
    'updatedAt', draft.updated_at
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."get_screening_review_draft"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."get_screening_review_draft"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.get_screening_review_draft(text) FROM authenticated;
