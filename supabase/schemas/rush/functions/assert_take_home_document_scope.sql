CREATE OR REPLACE FUNCTION rush.assert_take_home_document_scope()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform 1
  from rush.round_participations enrollment
  join rush.rounds stage on stage.id = enrollment.round_id and stage.kind = 'TAKE_HOME'
  join rush.applications application on application.id = enrollment.application_id
    and application.cycle_id = stage.cycle_id
  where enrollment.id = new.stage_enrollment_id
    and application.id = new.application_id and application.cycle_id = new.cycle_id
  for share of enrollment, stage, application;
  if not found then
    raise exception 'take-home document must belong to the application’s stage enrollment' using errcode = '23514';
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."assert_take_home_document_scope"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."assert_take_home_document_scope"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.assert_take_home_document_scope() FROM authenticated;

REVOKE ALL ON FUNCTION rush.assert_take_home_document_scope() FROM service_role;
