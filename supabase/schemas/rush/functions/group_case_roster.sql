CREATE OR REPLACE FUNCTION rush.group_case_roster (
  target_round_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  active_rubric_id text;
  can_see_speed_dating boolean;
  sd_round_id text;
  sd_scores jsonb := '{}'::jsonb;
  criteria jsonb;
  group_items jsonb;
  total_count integer;
  scored_count integer;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if round_row.kind <> 'GROUP_CASE' then
    raise exception 'not a Group Case round' using errcode = '55000';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
     or rush.is_active_screening_reviewer(round_row.cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select rubric.id into active_rubric_id
  from rush.rubrics rubric where rubric.round_id = target_round_id
  order by rubric.version desc limit 1;
  criteria := coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', criterion.id, 'name', criterion.name, 'description', criterion.description,
      'weight', criterion.weight, 'required', criterion.required
    ) order by criterion.position, criterion.id)
    from rush.rubric_criteria criterion where criterion.rubric_id = active_rubric_id
  ), '[]'::jsonb);

  can_see_speed_dating := rush.has_cycle_role(round_row.cycle_id, array['BOARD','PANEL','OWNER']::rush.member_role[]);
  if can_see_speed_dating then
    select id into sd_round_id
    from rush.rounds
    where cycle_id = round_row.cycle_id and kind = 'SPEED_DATING'
    order by created_at desc
    limit 1;
    if sd_round_id is not null then
      select coalesce(jsonb_object_agg(
        item->>'applicationId',
        jsonb_build_object('adjusted', item->'adjusted', 'mean', item->'mean', 'count', item->'count')
      ), '{}'::jsonb) into sd_scores
      from jsonb_array_elements(rush.speed_dating_results(sd_round_id)->'applicants') item;
    end if;
  end if;

  group_items := coalesce((
    with row_data as (
      select
        application.id application_id,
        pnm.name,
        case_group.id group_id,
        coalesce(case_group.name, 'Not in a group') group_name,
        coalesce((
          select jsonb_object_agg(rating."criterionId", rating.score)
          from jsonb_to_recordset(evaluation.ratings) rating("criterionId" text, score integer)
        ), '{}'::jsonb) scores,
        coalesce(evaluation.evidence, '') note,
        evaluation.updated_at saved_at,
        case when evaluation.rubric_id = active_rubric_id then (select jsonb_build_object(
      'valid', quality.valid, 'coverage', quality.coverage,
      'observedCount', quality.observed_count, 'criteriaCount', quality.criteria_count,
      'minimumObserved', quality.minimum_observed, 'missingRequired', to_jsonb(quality.missing_required)
    ) from rush.evaluation_observation_quality(evaluation.source_id) quality) end quality
      from rush.stage_enrollments participation
      join rush.applications application on application.id = participation.application_id
      join rush.pnms pnm on pnm.id = application.pnm_id
      left join rush.case_group_members membership on membership.application_id = application.id
      left join rush.case_groups case_group
        on case_group.id = membership.group_id and case_group.cycle_id = round_row.cycle_id
      left join rush.evaluation_assignments mine
        on mine.round_id = target_round_id
       and mine.application_id = application.id
       and mine.evaluator_id = actor
      left join lateral (
        select assessment.* from rush.assessments assessment
        where assessment.source = 'evaluation' and assessment.assignment_id = mine.id and assessment.voided_at is null
        order by assessment.version desc limit 1
      ) evaluation on true
      where participation.source = 'round_participation' and participation.round_id = target_round_id
        and application.status not in ('DRAFT', 'WITHDRAWN')
        and not exists (
          select 1 from rush.conflict_declarations conflict
          where conflict.application_id = application.id and conflict.declarer_id = actor
        )
    )
    select jsonb_agg(jsonb_build_object(
      'groupId', grouped.group_id,
      'groupName', grouped.group_name,
      'applicants', grouped.applicants
    ) order by grouped.group_id is null, grouped.group_name, grouped.group_id)
    from (
      select
        row_data.group_id,
        row_data.group_name,
        jsonb_agg(jsonb_build_object(
          'applicationId', row_data.application_id,
          'name', row_data.name,
          'scores', row_data.scores,
          'note', row_data.note,
          'savedAt', row_data.saved_at,
          'quality', row_data.quality,
          'speedDating', case when can_see_speed_dating then sd_scores->row_data.application_id end
        ) order by row_data.name, row_data.application_id) applicants
      from row_data
      group by row_data.group_id, row_data.group_name
    ) grouped
  ), '[]'::jsonb);

  select count(*), count(*) filter (where exists (
    select 1 from jsonb_each(applicant->'scores') entry where entry.value <> 'null'::jsonb
  )) into total_count, scored_count
  from jsonb_array_elements(group_items) case_group, jsonb_array_elements(case_group->'applicants') applicant;

  return jsonb_build_object(
    'roundId', round_row.id,
    'roundName', round_row.name,
    'roundStatus', round_row.status::text,
    'canSeeSpeedDating', can_see_speed_dating,
    'criteria', criteria,
    'progress', jsonb_build_object('scored', scored_count, 'total', total_count),
    'groups', group_items
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."group_case_roster"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."group_case_roster"(text) FROM PUBLIC;
