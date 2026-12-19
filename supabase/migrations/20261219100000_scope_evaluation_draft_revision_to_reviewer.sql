-- A replacement evaluator starts with a new private draft and revision history.

CREATE OR REPLACE FUNCTION rush.save_evaluation_draft_v2 (
  target_assignment_id text,
  submitted_ratings    jsonb,
  submitted_evidence   text,
  expected_revision    uuid,
  mutation_id          uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare draft_row rush.evaluation_drafts%rowtype; snapshot jsonb; result jsonb; next_revision uuid;
  fingerprint jsonb:=jsonb_build_object('ratings',submitted_ratings,'evidence',submitted_evidence,'expectedRevision',expected_revision);
begin
  if mutation_id is null then raise exception 'mutation id required' using errcode='22023'; end if;
  if submitted_ratings is null then raise exception 'invalid draft' using errcode='22023'; end if;
  perform rush.assert_evaluation_draft_access(target_assignment_id,true);
  -- Reassignment leaves the previous evaluator's private draft out of the new evaluator's revision history.
  select * into draft_row from rush.evaluation_drafts
  where assignment_id=target_assignment_id and evaluator_id=rush.actor_id();
  snapshot:=rush.evaluation_draft_snapshot(target_assignment_id);
  if draft_row.mutation_id=save_evaluation_draft_v2.mutation_id then
    if draft_row.mutation_payload<>fingerprint then raise exception 'mutation id reused with different payload' using errcode='22023'; end if;
    if snapshot=jsonb_build_object('assignmentId',target_assignment_id,'revision',draft_row.revision,'draft',draft_row.confirmed_result->'draft') then return draft_row.confirmed_result; end if;
    return jsonb_build_object('kind','conflict','snapshot',snapshot);
  end if;
  if draft_row.revision is distinct from expected_revision then return jsonb_build_object('kind','conflict','snapshot',snapshot); end if;
  perform rush.save_evaluation_draft(target_assignment_id,submitted_ratings,submitted_evidence);
  next_revision:=gen_random_uuid();
  update rush.evaluation_drafts set revision=next_revision where assignment_id=target_assignment_id;
  snapshot:=rush.evaluation_draft_snapshot(target_assignment_id);
  result:=jsonb_build_object('kind','saved','assignmentId',target_assignment_id,'revision',next_revision,
    'mutationId',mutation_id,'draft',snapshot->'draft');
  update rush.evaluation_drafts set mutation_id=save_evaluation_draft_v2.mutation_id,mutation_payload=fingerprint,confirmed_result=result where assignment_id=target_assignment_id;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION rush.submit_evaluation_v2 (
  target_assignment_id    text,
  submitted_ratings       jsonb,
  submitted_evidence      text,
  expected_draft_revision uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare current_revision uuid; submitted record;
begin
  perform rush.assert_evaluation_draft_access(target_assignment_id,true);
  select revision into current_revision from rush.evaluation_drafts
  where assignment_id=target_assignment_id and evaluator_id=rush.actor_id();
  if current_revision is distinct from expected_draft_revision then
    return jsonb_build_object('kind','conflict','snapshot',rush.evaluation_draft_snapshot(target_assignment_id));
  end if;
  select * into submitted from rush.submit_evaluation(target_assignment_id,submitted_ratings,submitted_evidence);
  return jsonb_build_object('kind','submitted','assignmentId',target_assignment_id,'evaluationId',submitted.evaluation_id,'score',submitted.score);
end $function$;
