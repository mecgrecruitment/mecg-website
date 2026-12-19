CREATE OR REPLACE FUNCTION rush.save_screening_review_draft_v2 (
  target_assignment_id text,
  draft_ratings        jsonb,
  draft_evidence       text,
  draft_recommendation text,
  expected_revision    uuid,
  mutation_id          uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare d rush.screening_review_drafts%rowtype; snapshot jsonb; result jsonb; next_revision uuid;
  fingerprint jsonb:=jsonb_build_object('ratings',draft_ratings,'evidence',draft_evidence,'recommendation',draft_recommendation,'expectedRevision',expected_revision);
begin
  if mutation_id is null then raise exception 'mutation id required' using errcode='22023'; end if;
  perform rush.assert_screening_draft_access(target_assignment_id,true);
  select * into d from rush.screening_review_drafts where assignment_id=target_assignment_id;
  snapshot:=rush.screening_draft_snapshot(target_assignment_id);
  if d.mutation_id=save_screening_review_draft_v2.mutation_id then
    if d.mutation_payload is distinct from fingerprint then raise exception 'mutation id reused with different payload' using errcode='22023'; end if;
    -- Exact receipt confirmation is read-only even after batch/deadline closure.
    -- A changed rubric or changed content cannot confirm an obsolete receipt.
    if snapshot=jsonb_build_object('assignmentId',target_assignment_id,'revision',d.revision,'draft',d.confirmed_result->'draft') then return d.confirmed_result; end if;
    return jsonb_build_object('kind','conflict','snapshot',snapshot);
  end if;
  perform rush.assert_screening_draft_writable(target_assignment_id);
  if d.revision is distinct from expected_revision then return jsonb_build_object('kind','conflict','snapshot',snapshot); end if;
  perform rush.save_screening_review_draft(target_assignment_id,draft_ratings,draft_evidence,draft_recommendation);
  next_revision:=gen_random_uuid();
  update rush.screening_review_drafts set revision=next_revision where assignment_id=target_assignment_id;
  snapshot:=rush.screening_draft_snapshot(target_assignment_id);
  result:=jsonb_build_object('kind','saved','assignmentId',target_assignment_id,'revision',next_revision,'mutationId',mutation_id,'draft',snapshot->'draft');
  update rush.screening_review_drafts set mutation_id=save_screening_review_draft_v2.mutation_id,mutation_payload=fingerprint,confirmed_result=result where assignment_id=target_assignment_id;
  return result;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_screening_review_draft_v2"(text, jsonb, text, text, uuid, uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_screening_review_draft_v2"(text, jsonb, text, text, uuid, uuid) FROM PUBLIC;
