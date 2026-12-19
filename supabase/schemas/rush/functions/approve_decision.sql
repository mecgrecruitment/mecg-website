CREATE OR REPLACE FUNCTION rush.approve_decision (
  target_decision_id text
)
  RETURNS TABLE (
    locked    boolean,
    approvals bigint
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_result jsonb;
  v_detail text;
  v_cycle text;
begin
  select d.cycle_id into v_cycle from rush.decisions d where d.id = target_decision_id;
  if v_cycle is null then raise exception 'decision missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(v_cycle, array['PANEL', 'OWNER']::rush.member_role[]) then
    raise exception 'panel role required' using errcode = '42501';
  end if;
  begin
    v_result := rush.decision_apply_approve(null, null, target_decision_id, null);
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    -- The old function ignored a repeat approval; keep answering with the current state.
    if (v_detail::jsonb) ->> 'code' in ('ALREADY_APPROVED', 'PROPOSER_CANNOT_APPROVE') then
      v_result := rush.decision_snapshot(target_decision_id) || jsonb_build_object('locked', false);
      v_result := v_result || jsonb_build_object('locked', v_result ->> 'status' = 'LOCKED');
    else
      perform rush.decision_legacy_raise(v_detail, 'approve');
    end if;
  end;
  locked := (v_result ->> 'locked')::boolean;
  approvals := (v_result ->> 'approvals')::bigint;
  return next;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."approve_decision"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."approve_decision"(text) FROM PUBLIC;
