CREATE OR REPLACE FUNCTION rush.peer_scores_released (
  p_status rush.round_status
)
  RETURNS boolean
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select p_status in ('FROZEN', 'FINALIZED', 'ARCHIVED');
$function$;

GRANT EXECUTE ON FUNCTION "rush"."peer_scores_released"(rush.round_status) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."peer_scores_released"(rush.round_status) FROM PUBLIC;
