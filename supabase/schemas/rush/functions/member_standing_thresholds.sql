CREATE OR REPLACE FUNCTION rush.member_standing_thresholds (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if target_cycle_id is null or not rush.standing_is_board(target_cycle_id) then
  raise exception 'Board access required' using errcode='42501'; end if;
 return rush.standing_thresholds_json(target_cycle_id);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."member_standing_thresholds"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."member_standing_thresholds"(text) FROM PUBLIC;
