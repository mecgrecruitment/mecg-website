CREATE OR REPLACE FUNCTION rush.evaluation_observation_quality (
  target_evaluation_id text
)
  RETURNS TABLE (
    coverage         numeric,
    observed_count   integer,
    criteria_count   integer,
    minimum_observed integer,
    missing_required text[],
    valid            boolean,
    weighted         numeric
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  with evidence as (
    select rubric.minimum_observed_criteria,
      count(criterion.id)::integer criteria_count,
      count(rating.score)::integer observed_count,
      coalesce((sum(criterion.weight) filter (where rating.score is not null))::numeric
        / nullif(sum(criterion.weight), 0), 0) coverage,
      coalesce(array_agg(criterion.name order by criterion.position, criterion.id)
        filter (where criterion.required and rating.score is null), '{}'::text[]) missing_required,
      8 * sum(criterion.weight * rating.score)::numeric
        / nullif(sum(criterion.weight) filter (where rating.score is not null), 0) weighted
    from rush.assessments evaluation
    join rush.rubrics rubric on rubric.id = evaluation.rubric_id
    left join rush.rubric_criteria criterion on criterion.rubric_id = rubric.id
    left join lateral jsonb_to_recordset(evaluation.ratings) rating("criterionId" text, score integer)
      on rating."criterionId" = criterion.id
    where evaluation.source = 'evaluation' and evaluation.source_id = target_evaluation_id
    group by rubric.minimum_observed_criteria
  )
  select evidence.coverage, evidence.observed_count, evidence.criteria_count,
    evidence.minimum_observed_criteria, evidence.missing_required,
    evidence.coverage >= 0.75 and evidence.observed_count >= evidence.minimum_observed_criteria
      and cardinality(evidence.missing_required) = 0 valid,
    case when evidence.coverage >= 0.75 and evidence.observed_count >= evidence.minimum_observed_criteria
      and cardinality(evidence.missing_required) = 0 then evidence.weighted end weighted
  from evidence;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."evaluation_observation_quality"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."evaluation_observation_quality"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.evaluation_observation_quality(text) FROM authenticated;
