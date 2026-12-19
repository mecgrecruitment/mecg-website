CREATE OR REPLACE FUNCTION rush.group_case_rating_snapshot (
  target_round_id       text,
  target_application_id text,
  target_actor          uuid
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object('applicationId',target_application_id,'revision',state.revision,
    'scores',coalesce((select jsonb_object_agg(r.criterion_id,r.score) from rush.criterion_ratings r where r.evaluation_id=e.id),'{}'::jsonb),
    'note',coalesce(e.evidence,''),'savedAt',e.updated_at,
    'quality',case when e.rubric_id=(select id from rush.rubrics where round_id=target_round_id order by version desc limit 1)
      then (select jsonb_build_object('valid',q.valid,'coverage',q.coverage,'observedCount',q.observed_count,
        'criteriaCount',q.criteria_count,'minimumObserved',q.minimum_observed,'missingRequired',to_jsonb(q.missing_required))
        from rush.evaluation_observation_quality(e.id) q) end)
  from (select 1) singleton
  left join rush.group_case_write_revisions state on state.round_id=target_round_id and state.application_id=target_application_id and state.evaluator_id=target_actor
  left join rush.evaluation_assignments assignment on assignment.round_id=target_round_id and assignment.application_id=target_application_id and assignment.evaluator_id=target_actor
  left join lateral (select * from rush.evaluations evaluation where evaluation.assignment_id=assignment.id and evaluation.voided_at is null order by evaluation.version desc limit 1) e on true;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."group_case_rating_snapshot"(text, text, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."group_case_rating_snapshot"(text, text, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.group_case_rating_snapshot(text, text, uuid) FROM authenticated;
