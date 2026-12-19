CREATE OR REPLACE FUNCTION rush.speed_dating_pair_setup (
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
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if round_row.kind <> 'SPEED_DATING'
     or not rush.has_cycle_role(round_row.cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'roundId', target_round_id,
    'roundStatus', round_row.status::text,
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object('applicationId', application.id, 'name', pnm.name) order by pnm.name, application.id)
      from rush.round_participations participation
      join rush.applications application on application.id = participation.application_id
      join rush.pnms pnm on pnm.id = application.pnm_id
      where participation.round_id = target_round_id
    ), '[]'::jsonb),
    'pairs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pair.id,
        'label', pair.label,
        'session', pair.session,
        'status', pair.status,
        'applicationIds', members.application_ids,
        'createdBy', pair.created_by,
        'evaluatorName', (select profile.display_name from rush.profiles profile where profile.id = pair.created_by),
        'submittedAt', (select max(claim.submitted_at) from rush.speed_dating_pair_claims claim where claim.pair_id = pair.id),
        'claimEvaluatorIds', coalesce((select jsonb_agg(claim.evaluator_id) from rush.speed_dating_pair_claims claim where claim.pair_id = pair.id), '[]'::jsonb)
      ) order by pair.session, pair.label)
      from rush.speed_dating_pairs pair
      cross join lateral (
        select jsonb_agg(member.application_id order by member.position) application_ids
        from rush.speed_dating_pair_members member
        where member.pair_id = pair.id
      ) members
      where pair.round_id = target_round_id
    ), '[]'::jsonb)
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."speed_dating_pair_setup"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."speed_dating_pair_setup"(text) FROM PUBLIC;
