CREATE OR REPLACE FUNCTION rush.placements_map()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if not rush.alumni_is_member() then raise exception 'Active membership required' using errcode='42501'; end if;
 return jsonb_build_object(
  'canManageAll',rush.alumni_is_board(),
  'entries',coalesce((select jsonb_agg(rush.placement_json(r) order by r.year desc, lower(r.employer), r.id) from rush.placements r),'[]'::jsonb),
  'alumni',coalesce((select jsonb_agg(jsonb_build_object(
    'id',a.id,'name',(select p.display_name from rush.profiles p where p.id=a.profile_id),
    'employer',a.employer,'role',a.job_title,'location',a.location,'gradTerm',a.grad_term) order by a.id)
   from rush.alumni_listings a where a.employer<>'' and a.location<>''),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."placements_map"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."placements_map"() FROM PUBLIC;
