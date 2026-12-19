CREATE OR REPLACE FUNCTION rush.my_staffing_availability (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if target_cycle_id is null or not rush.staffing_is_member(target_cycle_id) then
  raise exception 'Active membership required' using errcode='42501'; end if;
 return jsonb_build_object('cycleId',target_cycle_id) || rush.staffing_availability_json(target_cycle_id, rush.actor_id());
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."my_staffing_availability"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_staffing_availability"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.my_staffing_availability(text) FROM authenticated;
