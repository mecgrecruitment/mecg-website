CREATE OR REPLACE FUNCTION rush.alumni_directory()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id();
begin
 if not rush.alumni_is_member() then raise exception 'Active membership required' using errcode='42501'; end if;
 return jsonb_build_object(
  'canRemoveOthers',rush.alumni_is_board(),
  'mine',(select rush.alumni_listing_json(r) from rush.alumni_listings r where r.profile_id=actor),
  'defaults',(select jsonb_build_object('gradTerm',coalesce(btrim(p.grad_term),''),'major',coalesce(btrim(p.major),''))
   from rush.profiles p where p.id=actor),
  'entries',coalesce((select jsonb_agg(rush.alumni_listing_json(r)
   order by lower(coalesce((select p.display_name from rush.profiles p where p.id=r.profile_id),'')), r.id)
   from rush.alumni_listings r),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."alumni_directory"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."alumni_directory"() FROM PUBLIC;
