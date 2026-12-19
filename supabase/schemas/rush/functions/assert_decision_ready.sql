CREATE OR REPLACE FUNCTION rush.assert_decision_ready (
  target_application_id text
)
  RETURNS void
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if not exists (select 1 from rush.applications where id = target_application_id) then
    raise exception 'application missing' using errcode = 'P0002';
  end if;
  if not rush.is_decision_ready(target_application_id) then
    raise exception 'complete and freeze two evaluations in every weighted round before deciding' using errcode = '55000';
  end if;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."assert_decision_ready"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."assert_decision_ready"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.assert_decision_ready(text) FROM authenticated;
