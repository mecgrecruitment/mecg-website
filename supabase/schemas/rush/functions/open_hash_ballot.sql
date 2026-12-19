CREATE OR REPLACE FUNCTION rush.open_hash_ballot (
  target_cycle_id       text,
  target_application_id text,
  expected_stage        text
)
  RETURNS boolean
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select rush.control_hash_ballot(target_cycle_id, target_application_id, expected_stage, 'OPEN')::boolean;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."open_hash_ballot"(text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."open_hash_ballot"(text, text, text) FROM PUBLIC;
