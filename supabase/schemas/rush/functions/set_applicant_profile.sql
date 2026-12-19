CREATE OR REPLACE FUNCTION rush.set_applicant_profile (
  uniqname            text DEFAULT NULL::text,
  college             text DEFAULT NULL::text,
  grad_term           text DEFAULT NULL::text,
  accessibility_notes text DEFAULT NULL::text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode='42501'; end if;
  update rush.pnms as p set
    uniqname = coalesce(nullif(lower(trim(set_applicant_profile.uniqname)),''), p.uniqname),
    college = coalesce(nullif(trim(set_applicant_profile.college),''), p.college),
    grad_term = coalesce(nullif(trim(set_applicant_profile.grad_term),''), p.grad_term),
    accessibility_notes = coalesce(nullif(trim(set_applicant_profile.accessibility_notes),''), p.accessibility_notes)
  where p.auth_user_id = rush.actor_id();
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."set_applicant_profile"(text, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_applicant_profile"(text, text, text, text) FROM PUBLIC;
