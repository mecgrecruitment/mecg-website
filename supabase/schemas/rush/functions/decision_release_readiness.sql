CREATE OR REPLACE FUNCTION rush.decision_release_readiness (
  p_cycle_id        text,
  p_application_ids text[] DEFAULT NULL::text[]
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_items jsonb;
  v_blockers jsonb;
  v_eligible integer;
  v_blocked integer;
  v_awaiting integer;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.authz_has('RELEASE', p_cycle_id) then raise exception 'panel role required' using errcode = '42501'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('decisionId', d.id, 'applicationId', d.application_id, 'outcome', d.outcome,
           'reasonCode', rush.decision_release_blocker(d.id)) order by d.id), '[]'::jsonb)
    into v_items
  from rush.decisions d
  where d.cycle_id = p_cycle_id and d.status = 'LOCKED'
    and (p_application_ids is null or d.application_id = any (p_application_ids));

  select count(*) filter (where x ->> 'reasonCode' is null), count(*) filter (where x ->> 'reasonCode' is not null)
    into v_eligible, v_blocked
  from jsonb_array_elements(v_items) x;

  select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'message', rush.decision_blocker_message(s.code), 'count', s.n)
           order by s.code), '[]'::jsonb)
    into v_blockers
  from (select x ->> 'reasonCode' as code, count(*) as n from jsonb_array_elements(v_items) x
        where x ->> 'reasonCode' is not null group by 1) s;

  select count(*) into v_awaiting
  from rush.decisions d
  where d.cycle_id = p_cycle_id and d.status in ('PENDING', 'APPROVED')
    and (p_application_ids is null or d.application_id = any (p_application_ids));

  return jsonb_build_object('cycleId', p_cycle_id, 'total', v_eligible + v_blocked, 'eligible', v_eligible,
    'blocked', v_blocked, 'awaitingApproval', v_awaiting, 'canRelease', v_eligible > 0,
    'blockers', v_blockers, 'items', v_items);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_release_readiness"(text, text[]) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_release_readiness"(text, text[]) FROM PUBLIC;
