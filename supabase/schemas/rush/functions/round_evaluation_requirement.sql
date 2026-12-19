CREATE OR REPLACE FUNCTION rush.round_evaluation_requirement (
  p_round_id       text,
  p_application_id text
)
  RETURNS integer
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select coalesce((
    select case when r.kind in ('SPEED_DATING', 'GROUP_CASE') then greatest(e.required_evaluators, 2)
                else coalesce(e.required_evaluators, 2) end
    from rush.rounds r
    left join rush.stage_enrollments e on e.round_id = r.id and e.application_id = p_application_id
      and e.source = 'round_participation' and r.kind <> 'APPLICATION_SCREEN'
    where r.id = p_round_id
  ), 2);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."round_evaluation_requirement"(text, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."round_evaluation_requirement"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.round_evaluation_requirement(text, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.round_evaluation_requirement(text, text) FROM service_role;
