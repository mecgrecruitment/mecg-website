CREATE OR REPLACE FUNCTION rush.create_decision (
  target_cycle_id       text,
  target_application_id text,
  target_outcome        rush.decision_outcome,
  decision_reason       text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_result jsonb;
  v_detail text;
begin
  if not rush.has_cycle_role(target_cycle_id, array['PANEL', 'OWNER']::rush.member_role[]) then
    raise exception 'panel role required' using errcode = '42501';
  end if;
  if char_length(trim(decision_reason)) not between 1 and 4000 then
    raise exception 'reason required' using errcode = '22023';
  end if;
  if not exists (select 1 from rush.applications where id = target_application_id and cycle_id = target_cycle_id) then
    raise exception 'application missing' using errcode = 'P0002';
  end if;
  begin
    v_result := rush.decision_apply_record(null, null, target_application_id, target_outcome::text, decision_reason, false);
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    perform rush.decision_legacy_raise(v_detail, 'record');
  end;
  return v_result ->> 'decisionId';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."create_decision"(text, text, rush.decision_outcome, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."create_decision"(text, text, rush.decision_outcome, text) FROM PUBLIC;
