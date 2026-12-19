CREATE OR REPLACE FUNCTION rush.current_hash_stage (
  target_cycle_id text
)
  RETURNS text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select case when c.status = 'DECISION_LOCK' then 'FINAL'
              when c.status in ('OPEN', 'IN_PROCESS') then c.hash_stage end
  from rush.rush_cycles c where c.id = target_cycle_id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."current_hash_stage"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."current_hash_stage"(text) FROM PUBLIC;
