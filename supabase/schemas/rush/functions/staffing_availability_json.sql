CREATE OR REPLACE FUNCTION rush.staffing_availability_json (
  target_cycle_id text,
  target_user     uuid
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  'submitted',a.user_id is not null,
  'weeklyHours',a.weekly_hours,
  'skills',to_jsonb(coalesce(a.skills,'{}'::text[])),
  'preferredProjectIds',to_jsonb(coalesce(a.preferred_project_ids,'{}'::text[])),
  'notes',coalesce(a.notes,''),
  'revision',coalesce(a.revision,0),
  'updatedAt',a.updated_at)
 from (select 1) one left join rush.staffing_availability a on a.cycle_id=target_cycle_id and a.user_id=target_user;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."staffing_availability_json"(text, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."staffing_availability_json"(text, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.staffing_availability_json(text, uuid) FROM authenticated;
