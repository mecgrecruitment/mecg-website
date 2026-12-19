CREATE OR REPLACE FUNCTION rush.acknowledge_round_calibration (
  target_round_id  text,
  target_rubric_id text
)
  RETURNS timestamp WITH time zone
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_cycle_id text;
  round_kind text;
  active_rubric_id text;
  acknowledged timestamptz;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select cycle_id, kind::text into target_cycle_id, round_kind
  from rush.rounds
  where id = target_round_id and status in ('PUBLISHED','ACTIVE')
  for share;
  if target_cycle_id is null then raise exception 'calibration unavailable' using errcode = '55000'; end if;
  if not exists (
    select 1 from rush.evaluation_assignments assignment
    where assignment.round_id = target_round_id
      and assignment.evaluator_id = actor
      and assignment.status in ('ASSIGNED','IN_PROGRESS')
  ) and not (
    round_kind = 'SPEED_DATING'
    and rush.has_cycle_role(target_cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
  ) then raise exception 'round assignment missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(target_cycle_id, array['MEMBER','BOARD','PANEL','OWNER','RECRUITMENT_COMMITTEE']::rush.member_role[]) then
    raise exception 'role revoked' using errcode = '42501';
  end if;
  select id into active_rubric_id from rush.rubrics
  where round_id = target_round_id order by version desc limit 1;
  if active_rubric_id is null or active_rubric_id <> target_rubric_id then
    raise exception 'rubric changed; review the active version' using errcode = '55000';
  end if;
  insert into rush.round_calibration_acknowledgements(round_id, rubric_id, evaluator_id)
  values(target_round_id, target_rubric_id, actor)
  on conflict (round_id, rubric_id, evaluator_id) do update
    set acknowledged_at = round_calibration_acknowledgements.acknowledged_at
  returning acknowledged_at into acknowledged;
  if not exists (
    select 1 from rush.audit_events event
    where event.actor_id = actor
      and event.action = 'ROUND_CALIBRATION_ACKNOWLEDGED'
      and event.resource = 'Rubric'
      and event.resource_id = target_rubric_id
  ) then
    insert into rush.audit_events(actor_id, cycle_id, action, resource, resource_id, metadata)
    values(actor, target_cycle_id, 'ROUND_CALIBRATION_ACKNOWLEDGED', 'Rubric', target_rubric_id,
      jsonb_build_object('roundId', target_round_id, 'advisoryOnly', true, 'automaticScoreAdjustment', false));
  end if;
  return acknowledged;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."acknowledge_round_calibration"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."acknowledge_round_calibration"(text, text) FROM PUBLIC;
