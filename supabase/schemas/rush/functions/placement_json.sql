CREATE OR REPLACE FUNCTION rush.placement_json (
  r rush.placements
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  'id',r.id,'isMine',r.profile_id is not distinct from rush.actor_id(),'isBoardEntry',r.profile_id is null,
  'name',case when r.profile_id is null then r.person_name else (select p.display_name from rush.profiles p where p.id=r.profile_id) end,
  'kind',r.kind,'year',r.year,'employer',r.employer,'role',r.role,'cityKey',r.city_key,
  'revision',r.revision,'updatedAt',r.updated_at);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."placement_json"(rush.placements) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."placement_json"(rush.placements) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.placement_json(rush.placements) FROM authenticated;
