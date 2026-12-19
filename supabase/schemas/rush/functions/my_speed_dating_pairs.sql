CREATE OR REPLACE FUNCTION rush.my_speed_dating_pairs (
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
  applicant_items jsonb;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if round_row.kind <> 'SPEED_DATING'
     or not rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
     or rush.is_active_screening_reviewer(round_row.cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select rubric.id into active_rubric_id
  from rush.rubrics rubric
  where rubric.round_id = target_round_id
  order by rubric.version desc
  limit 1;

  applicant_items := coalesce((
    select jsonb_agg(jsonb_build_object(
      'applicationId', application.id,
      'name', pnm.name,
      'scored', exists (
        select 1 from rush.evaluation_assignments assignment
        where assignment.round_id = target_round_id
          and assignment.application_id = application.id
          and assignment.evaluator_id = actor
          and (
            assignment.status in ('SUBMITTED', 'LOCKED')
            or exists (
              select 1 from rush.evaluations evaluation
              where evaluation.assignment_id = assignment.id
                and evaluation.status in ('SUBMITTED', 'LOCKED')
            )
          )
      )
    ) order by pnm.name, application.id)
    from rush.round_participations participation
    join rush.applications application on application.id = participation.application_id
    join rush.pnms pnm on pnm.id = application.pnm_id
    where participation.round_id = target_round_id
      and not exists (
        select 1 from rush.conflict_declarations conflict
        where conflict.application_id = application.id and conflict.declarer_id = actor
      )
  ), '[]'::jsonb);

  return jsonb_build_object(
    'roundId', round_row.id,
    'roundName', round_row.name,
    'roundStatus', round_row.status::text,
    'calibrated', active_rubric_id is not null and exists (
      select 1 from rush.round_calibration_acknowledgements acknowledgement
      where acknowledgement.round_id = target_round_id
        and acknowledgement.rubric_id = active_rubric_id
        and acknowledgement.evaluator_id = actor
    ),
    'criterion', (
      select jsonb_build_object(
        'id', criterion.id,
        'name', criterion.name,
        'description', criterion.description
      )
      from rush.rubric_criteria criterion
      where criterion.rubric_id = active_rubric_id
      order by criterion.position
      limit 1
    ),
    'rubricReady', active_rubric_id is not null and (
      select count(*) = 1
        and max(criterion.weight) = 100
        and bool_and(criterion.required)
      from rush.rubric_criteria criterion
      where criterion.rubric_id = active_rubric_id
    ),
    'applicants', applicant_items,
    'progress', jsonb_build_object(
      'scored', (
        select count(*) from jsonb_array_elements(applicant_items) item
        where (item->>'scored')::boolean
      ),
      'total', jsonb_array_length(applicant_items)
    ),
    'pairs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pair.id,
        'label', pair.label,
        'session', pair.session,
        'tableNumber', pair.table_number,
        'claimed', true,
        'submittedAt', claim.submitted_at,
        'members', members.items
      ) order by
        case when claim.submitted_at is null then 0 else 1 end,
        pair.session,
        pair.label
      )
      from rush.speed_dating_pairs pair
      join rush.speed_dating_pair_claims claim
        on claim.pair_id = pair.id and claim.evaluator_id = actor
      cross join lateral (
        select jsonb_agg(jsonb_build_object(
          'applicationId', member.application_id,
          'name', pnm.name,
          'position', member.position,
          'assignmentId', assignment.id,
          'assignmentStatus', assignment.status::text
        ) order by member.position) as items
        from rush.speed_dating_pair_members member
        join rush.applications application on application.id = member.application_id
        join rush.pnms pnm on pnm.id = application.pnm_id
        left join rush.evaluation_assignments assignment
          on assignment.round_id = member.round_id
         and assignment.application_id = member.application_id
         and assignment.evaluator_id = actor
        where member.pair_id = pair.id
      ) members
      where pair.round_id = target_round_id
        and pair.status = 'PUBLISHED'
        and not exists (
          select 1
          from rush.speed_dating_pair_members member
          join rush.conflict_declarations conflict
            on conflict.application_id = member.application_id and conflict.declarer_id = actor
          where member.pair_id = pair.id
        )
    ), '[]'::jsonb)
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_speed_dating_pairs"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_speed_dating_pairs"(text) FROM PUBLIC;
