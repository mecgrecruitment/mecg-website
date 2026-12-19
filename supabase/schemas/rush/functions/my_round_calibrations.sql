CREATE OR REPLACE FUNCTION rush.my_round_calibrations (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id();
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.has_cycle_role(target_cycle_id, array['MEMBER','BOARD','PANEL','OWNER','RECRUITMENT_COMMITTEE']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'roundId', assigned.round_id,
      'rubricId', assigned.rubric_id,
      'acknowledgedAt', acknowledgement.acknowledged_at
    ) order by assigned.round_name)
    from (
      select distinct r.id round_id, r.name round_name, active_rubric.id rubric_id
      from rush.evaluation_assignments assignment
      join rush.rounds r on r.id = assignment.round_id and r.cycle_id = target_cycle_id
      join lateral (
        select rubric.id from rush.rubrics rubric
        where rubric.round_id = r.id order by rubric.version desc limit 1
      ) active_rubric on true
      where assignment.evaluator_id = actor
        and assignment.status in ('ASSIGNED','IN_PROGRESS')
    ) assigned
    left join rush.round_calibration_acknowledgements acknowledgement
      on acknowledgement.round_id = assigned.round_id
     and acknowledgement.rubric_id = assigned.rubric_id
     and acknowledgement.evaluator_id = actor
  ), '[]'::jsonb);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_round_calibrations"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_round_calibrations"(text) FROM PUBLIC;
