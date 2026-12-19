CREATE OR REPLACE FUNCTION rush.round_calibration_detail (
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
  result jsonb;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if not exists (
    select 1 from rush.evaluation_assignments assignment
    where assignment.round_id = target_round_id
      and assignment.evaluator_id = actor
      and assignment.status in ('ASSIGNED','IN_PROGRESS')
  ) and not coalesce(
    round_row.kind = 'SPEED_DATING'
    and rush.has_cycle_role(round_row.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[]),
    false
  ) then raise exception 'round assignment missing' using errcode = 'P0002'; end if;

  select jsonb_build_object(
    'roundId', round.id,
    'roundName', round.name,
    'roundStatus', round.status,
    'rubricId', rubric.id,
    'rubricVersion', rubric.version,
    'acknowledgedAt', acknowledgement.acknowledged_at,
    'criteria', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', criterion.id,
        'name', criterion.name,
        'description', criterion.description,
        'weight', criterion.weight,
        'required', criterion.required
      ) order by criterion.position)
      from rush.rubric_criteria criterion where criterion.rubric_id = rubric.id
    ), '[]'::jsonb)
  ) into result
  from rush.rounds round
  join lateral (
    select active.* from rush.rubrics active
    where active.round_id = round.id order by active.version desc limit 1
  ) rubric on true
  left join rush.round_calibration_acknowledgements acknowledgement
    on acknowledgement.round_id = round.id
   and acknowledgement.rubric_id = rubric.id
   and acknowledgement.evaluator_id = actor
  where round.id = target_round_id and round.status in ('PUBLISHED','ACTIVE');
  if result is null then raise exception 'calibration unavailable' using errcode = '55000'; end if;
  return result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."round_calibration_detail"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."round_calibration_detail"(text) FROM PUBLIC;
