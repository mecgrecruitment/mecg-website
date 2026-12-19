CREATE OR REPLACE FUNCTION rush.get_evaluation_draft (
  target_assignment_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  assignment_row rush.evaluation_assignments%rowtype;
  active_rubric_id text;
  draft_row rush.assessments%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  select * into assignment_row
  from rush.evaluation_assignments
  where id = target_assignment_id and evaluator_id = actor;
  if assignment_row.id is null then raise exception 'assignment not found' using errcode = 'P0002'; end if;
  if assignment_row.status not in ('ASSIGNED', 'IN_PROGRESS') then return null; end if;

  select r.id into active_rubric_id
  from rush.rubrics r
  where r.round_id = assignment_row.round_id
  order by r.version desc
  limit 1;
  if active_rubric_id is null then return null; end if;

  select * into draft_row
  from rush.assessments d
  where d.source = 'evaluation_draft' and d.source_id = target_assignment_id
    and d.reviewer_id = actor
    and d.rubric_id = active_rubric_id;

  if draft_row.assignment_id is null then return null; end if;
  return jsonb_build_object(
    'ratings', draft_row.ratings,
    'evidence', coalesce(draft_row.evidence, ''),
    'updatedAt', draft_row.updated_at
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."get_evaluation_draft"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."get_evaluation_draft"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.get_evaluation_draft(text) FROM authenticated;
