CREATE OR REPLACE FUNCTION rush.applicant_prior_cycles (
  target_application_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
      'cycleName', c.name,
      'status', prior.status,
      'submittedAt', prior.submitted_at
    ) order by prior.created_at desc)
    from rush.applications current_app
    join rush.applications prior on prior.pnm_id = current_app.pnm_id and prior.id <> current_app.id
    join rush.rush_cycles c on c.id = prior.cycle_id
    where current_app.id = target_application_id
      and rush.has_cycle_capability(current_app.cycle_id, 'APPLICANT_OPERATIONS')
  ), '[]'::jsonb);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."applicant_prior_cycles"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."applicant_prior_cycles"(text) FROM PUBLIC;
