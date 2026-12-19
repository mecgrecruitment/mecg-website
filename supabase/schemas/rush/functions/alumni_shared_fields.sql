CREATE OR REPLACE FUNCTION rush.alumni_shared_fields (
  r rush.alumni_listings
)
  RETURNS text[]
  LANGUAGE sql
  IMMUTABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select array_remove(array[
  case when r.grad_term<>'' then 'gradTerm' end, case when r.major<>'' then 'major' end,
  case when r.employer<>'' then 'employer' end, case when r.job_title<>'' then 'jobTitle' end,
  case when r.location<>'' then 'location' end, case when r.linkedin_url<>'' then 'linkedinUrl' end,
  case when r.contact_email<>'' then 'contactEmail' end, case when r.note<>'' then 'note' end], null);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."alumni_shared_fields"(rush.alumni_listings) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."alumni_shared_fields"(rush.alumni_listings) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.alumni_shared_fields(rush.alumni_listings) FROM authenticated;
