CREATE OR REPLACE FUNCTION rush.my_speed_dating_roster (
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
  active_criterion_id text;
  applicant_items jsonb;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if round_row.kind <> 'SPEED_DATING' then
    raise exception 'not a Speed Dating round' using errcode = '55000';
  end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
     or rush.is_active_screening_reviewer(round_row.cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select rubric.id into active_rubric_id
  from rush.rubrics rubric
  where rubric.round_id = target_round_id
  order by rubric.version desc
  limit 1;
  select criterion.id into active_criterion_id
  from rush.rubric_criteria criterion
  where criterion.rubric_id = active_rubric_id
  order by criterion.position
  limit 1;

  applicant_items := coalesce((
    select jsonb_agg(jsonb_build_object(
      'applicationId', application.id,
      'name', pnm.name,
      'score', mine.score,
      'note', coalesce(mine.note, ''),
      'session', mine.session,
      'savedAt', mine.saved_at
    ) order by pnm.name, application.id)
    from rush.stage_enrollments participation
    join rush.applications application on application.id = participation.application_id
    join rush.pnms pnm on pnm.id = application.pnm_id
    left join lateral (
      select rating.score, rating.note, evaluation.session, evaluation.updated_at saved_at
      from rush.evaluation_assignments assignment
      join lateral (
        select candidate.ratings, candidate.session, candidate.updated_at
        from rush.assessments candidate
        where candidate.source = 'evaluation' and candidate.assignment_id = assignment.id
          and candidate.voided_at is null
          and candidate.status in ('SUBMITTED', 'LOCKED')
        order by candidate.version desc
        limit 1
      ) evaluation on true
      join lateral jsonb_to_recordset(evaluation.ratings) rating("criterionId" text, score integer, note text)
        on rating."criterionId" = active_criterion_id
      where assignment.round_id = target_round_id
        and assignment.application_id = application.id
        and assignment.evaluator_id = actor
    ) mine on true
    where participation.source = 'round_participation' and participation.round_id = target_round_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
      and not exists (
        select 1 from rush.conflict_declarations conflict
        where conflict.application_id = application.id and conflict.declarer_id = actor
      )
  ), '[]'::jsonb);

  return jsonb_build_object(
    'roundId', round_row.id,
    'roundName', round_row.name,
    'roundStatus', round_row.status::text,
    'criterion', (
      select jsonb_build_object(
        'id', criterion.id,
        'name', criterion.name,
        'description', criterion.description
      )
      from rush.rubric_criteria criterion
      where criterion.id = active_criterion_id
    ),
    'rubricReady', active_rubric_id is not null and (
      select count(*) = 1
        and max(criterion.weight) = 100
        and bool_and(criterion.required)
      from rush.rubric_criteria criterion
      where criterion.rubric_id = active_rubric_id
    ),
    'progress', jsonb_build_object(
      'scored', (
        select count(*) from jsonb_array_elements(applicant_items) item
        where item->'score' <> 'null'::jsonb
      ),
      'total', jsonb_array_length(applicant_items)
    ),
    'applicants', applicant_items
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_speed_dating_roster"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_speed_dating_roster"(text) FROM PUBLIC;
