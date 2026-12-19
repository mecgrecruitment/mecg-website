CREATE OR REPLACE FUNCTION rush.take_home_review_files (
  target_assignment_id text,
  target_document_id   text DEFAULT NULL::text
)
  RETURNS SETOF rush.documents
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  enrollment_id text;
  enrolled_application_id text;
  enrolled_cycle_id text;
begin
  perform rush.assert_evaluation_draft_access(target_assignment_id, false);

  select enrollment.id, assignment.application_id, stage.cycle_id
  into enrollment_id, enrolled_application_id, enrolled_cycle_id
  from rush.evaluation_assignments assignment
  join rush.rounds stage on stage.id = assignment.round_id
  join rush.round_participations enrollment on enrollment.round_id = stage.id
    and enrollment.application_id = assignment.application_id
  where assignment.id = target_assignment_id
    and assignment.evaluator_id = rush.actor_id()
    and assignment.status in ('ASSIGNED', 'IN_PROGRESS')
    and stage.kind = 'TAKE_HOME' and stage.status = 'ACTIVE'
    and (stage.closes_at is null or stage.closes_at >= statement_timestamp());

  if not found then
    raise exception 'take-home review is unavailable' using errcode = 'P0002';
  end if;

  return query select d.* from rush.documents d
  where d.stage_enrollment_id = enrollment_id and d.kind = 'TAKE_HOME' and d.state = 'ATTACHED'
    and d.application_id = enrolled_application_id and d.cycle_id = enrolled_cycle_id
    and (target_document_id is null or d.id = target_document_id)
  order by d.file_name, d.id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."take_home_review_files"(text, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."take_home_review_files"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.take_home_review_files(text, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.take_home_review_files(text, text) FROM service_role;
