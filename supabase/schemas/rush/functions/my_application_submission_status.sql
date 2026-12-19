CREATE OR REPLACE FUNCTION rush.my_application_submission_status()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  application_row rush.applications%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select a.* into application_row
  from rush.applications a
  join rush.pnms p on p.id = a.pnm_id
  join rush.rush_cycles c on c.id = a.cycle_id
  where p.auth_user_id = actor and c.status <> 'ARCHIVED'
  order by c.created_at desc
  limit 1;
  if application_row.id is null then return null; end if;

  return jsonb_build_object(
    'applicationId', application_row.id,
    'status', application_row.status::text,
    'submitted', application_row.submitted_at is not null
      and application_row.status not in ('DRAFT', 'NEEDS_INFO')
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_application_submission_status"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_application_submission_status"() FROM PUBLIC;
