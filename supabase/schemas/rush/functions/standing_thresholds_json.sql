CREATE OR REPLACE FUNCTION rush.standing_thresholds_json (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  -- Defaults for a cycle with no saved row; keep in step with the table defaults.
  'minAttendancePct',coalesce(s.min_attendance_pct,50),
  'minProjects',coalesce(s.min_projects,1),
  'requireOnboarding',coalesce(s.require_onboarding,true),
  'revision',coalesce(s.revision,0),
  'updatedAt',s.updated_at,
  'configured',s.cycle_id is not null)
 from (select target_cycle_id as id) c left join rush.member_standing_settings s on s.cycle_id=c.id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."standing_thresholds_json"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."standing_thresholds_json"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.standing_thresholds_json(text) FROM authenticated;
