CREATE OR REPLACE FUNCTION rush.decision_evidence_rounds (
  target_application_id text
)
  RETURNS TABLE (
    round_id                  text,
    round_name                text,
    kind                      text,
    status                    text,
    valid_locked_evaluations  integer,
    missing_required_criteria text[]
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select r.id, r.name, r.kind::text, r.status::text,
    count(distinct evidence.evaluator_id) filter (where evidence.valid)::integer,
    coalesce(array_agg(distinct evidence.missing_name order by evidence.missing_name)
      filter (where evidence.missing_name is not null), '{}'::text[])
  from rush.applications a
  join rush.rounds r on r.cycle_id = a.cycle_id and r.weight > 0
  left join lateral (
    select ea.evaluator_id, quality.valid, missing.name missing_name
    from rush.evaluation_assignments ea
    join lateral (
      select evaluation.source_id as id, evaluation.rubric_id, evaluation.status
      from rush.assessments evaluation
      where evaluation.source = 'evaluation' and evaluation.assignment_id = ea.id and evaluation.voided_at is null
      order by evaluation.version desc limit 1
    ) e on true
    join rush.rubrics rubric on rubric.id = e.rubric_id and rubric.round_id = r.id
      and rubric.id = (select active.id from rush.rubrics active where active.round_id = r.id order by active.version desc limit 1)
    cross join lateral rush.evaluation_observation_quality(e.id) quality
    left join lateral unnest(quality.missing_required) missing(name) on true
    where ea.round_id = r.id and ea.application_id = a.id and e.status = 'LOCKED'
      and not exists (select 1 from rush.conflict_declarations conflict
        where conflict.application_id = a.id and conflict.declarer_id = ea.evaluator_id)
  ) evidence on true
  where a.id = target_application_id
  group by r.id, r.name, r.kind, r.status;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_evidence_rounds"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_evidence_rounds"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_evidence_rounds(text) FROM authenticated;
