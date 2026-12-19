CREATE OR REPLACE FUNCTION rush.decision_apply_release_batch (
  p_command_id uuid,
  p_command    text,
  p_cycle_id   text,
  p_expected   jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  d record;
  v_current jsonb;
  v_expected jsonb;
  v_reason text;
  v_items jsonb := '[]'::jsonb;
  v_released integer := 0;
  v_skipped integer := 0;
  v_result jsonb;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.authz_has('RELEASE', p_cycle_id) then raise exception 'panel role required' using errcode = '42501'; end if;
  if p_expected is null or jsonb_typeof(p_expected) <> 'array' then raise exception 'invalid release snapshot' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_expected) x where jsonb_typeof(x) <> 'object'
    or jsonb_typeof(x -> 'decisionId') is distinct from 'string' or jsonb_typeof(x -> 'outcome') is distinct from 'string') then
    raise exception 'invalid release snapshot' using errcode = '22023';
  end if;
  -- Serialize batch releases in this cycle; single release's row lock coordinates with these.
  perform pg_advisory_xact_lock(hashtextextended('decision-release:' || p_cycle_id, 0));
  perform 1 from rush.decisions where cycle_id = p_cycle_id and status = 'LOCKED' order by id for update;
  select coalesce(jsonb_agg(jsonb_build_object('decisionId', x ->> 'decisionId', 'outcome', x ->> 'outcome', 'reasonCode', x -> 'reasonCode')
           order by x ->> 'decisionId'), '[]'::jsonb)
    into v_current from jsonb_array_elements(rush.decision_release_readiness(p_cycle_id) -> 'items') x;
  select coalesce(jsonb_agg(jsonb_build_object('decisionId', x ->> 'decisionId', 'outcome', x ->> 'outcome', 'reasonCode', x -> 'reasonCode')
           order by x ->> 'decisionId'), '[]'::jsonb)
    into v_expected from jsonb_array_elements(p_expected) x;
  if v_current <> v_expected then
    raise exception 'release cohort changed; review again' using errcode = '40001',
      detail = rush.decision_release_readiness(p_cycle_id)::text;
  end if;

  for d in
    select ds.id, ds.application_id, ds.outcome from rush.decisions ds
    join jsonb_array_elements(v_expected) x on x ->> 'decisionId' = ds.id
    where ds.cycle_id = p_cycle_id and ds.status = 'LOCKED' order by ds.id
  loop
    select x ->> 'reasonCode' into v_reason from jsonb_array_elements(v_expected) x where x ->> 'decisionId' = d.id;
    if v_reason is null then v_reason := rush.decision_release_blocker(d.id); end if;
    if v_reason is null then
      begin
        perform rush.decision_apply_release(p_command_id, p_command, d.id, null);
        v_released := v_released + 1;
      exception when others then
        -- Do not infer a conflict or readiness issue from an unrelated SQL error.
        if sqlstate in ('42501', '55000', 'P0001', 'P0002') then
          v_reason := coalesce(rush.decision_release_blocker(d.id), 'RELEASE_FAILED');
        else
          v_reason := 'RELEASE_FAILED';
        end if;
      end;
    end if;
    if v_reason is not null then v_skipped := v_skipped + 1; end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object('decisionId', d.id, 'applicationId', d.application_id,
      'outcome', d.outcome, 'reasonCode', v_reason, 'released', v_reason is null));
  end loop;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), p_cycle_id, 'DECISIONS_RELEASED_BATCH', 'RushCycle', p_cycle_id,
    jsonb_build_object('released', v_released, 'skipped', v_skipped, 'items', v_items));
  v_result := jsonb_build_object('released', v_released, 'skipped', v_skipped, 'items', v_items);
  -- Counts only: per-applicant events were written by each release.
  perform rush.kernel_emit(p_command_id, p_command, 'cycle', p_cycle_id, 'decision.batch_released',
    jsonb_build_object('released', v_released, 'skipped', v_skipped), p_cycle_id);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_apply_release_batch"(uuid, text, text, jsonb) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_apply_release_batch"(uuid, text, text, jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_apply_release_batch(uuid, text, text, jsonb) FROM authenticated;
