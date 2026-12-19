CREATE OR REPLACE FUNCTION rush.alumni_listing_json (
  r rush.alumni_listings
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  'id',r.id,'isMine',r.profile_id is not distinct from rush.actor_id(),
  'name',(select p.display_name from rush.profiles p where p.id=r.profile_id),
  'gradTerm',r.grad_term,'major',r.major,'employer',r.employer,'jobTitle',r.job_title,'location',r.location,
  'linkedinUrl',r.linkedin_url,'contactEmail',r.contact_email,'note',r.note,
  'revision',r.revision,'updatedAt',r.updated_at);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."alumni_listing_json"(rush.alumni_listings) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."alumni_listing_json"(rush.alumni_listings) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.alumni_listing_json(rush.alumni_listings) FROM authenticated;
