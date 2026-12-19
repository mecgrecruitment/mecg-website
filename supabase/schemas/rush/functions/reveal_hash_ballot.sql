CREATE OR REPLACE FUNCTION rush.reveal_hash_ballot (
  target_cycle_id       text,
  target_application_id text,
  expected_stage        text
)
  RETURNS jsonb
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select rush.control_hash_ballot(target_cycle_id, target_application_id, expected_stage, 'REVEAL');
$function$;

GRANT EXECUTE ON FUNCTION "rush"."reveal_hash_ballot"(text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."reveal_hash_ballot"(text, text, text) FROM PUBLIC;
