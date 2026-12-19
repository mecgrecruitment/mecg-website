CREATE OR REPLACE FUNCTION rush.release_decision (
  target_decision_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_cycle text;
  v_detail text;
begin
  select d.cycle_id into v_cycle from rush.decisions d where d.id = target_decision_id;
  if v_cycle is null then raise exception 'decision missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(v_cycle, array['PANEL', 'OWNER']::rush.member_role[]) then
    raise exception 'panel role required' using errcode = '42501';
  end if;
  begin
    perform rush.decision_apply_release(null, null, target_decision_id, null);
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    perform rush.decision_legacy_raise(v_detail, 'release');
  end;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."release_decision"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."release_decision"(text) FROM PUBLIC;
