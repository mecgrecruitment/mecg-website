CREATE OR REPLACE FUNCTION rush.submit_application_reliable (
  applicant_name      text,
  applicant_contact   text,
  preferred_name      text    DEFAULT NULL::text,
  phone               text    DEFAULT NULL::text,
  class_year          text    DEFAULT NULL::text,
  major               text    DEFAULT NULL::text,
  linkedin_url        text    DEFAULT NULL::text,
  resume_storage_path text    DEFAULT NULL::text,
  answers             jsonb   DEFAULT '{}'::jsonb,
  consent             boolean DEFAULT true,
  uniqname            text    DEFAULT NULL::text,
  college             text    DEFAULT NULL::text,
  grad_term           text    DEFAULT NULL::text,
  accessibility_notes text    DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  result jsonb;
begin
  result := rush.submit_application(
    applicant_name, applicant_contact, preferred_name, phone, class_year,
    major, linkedin_url, resume_storage_path, answers, consent, uniqname,
    college, grad_term, accessibility_notes);
  if coalesce((result->>'submittedNow')::boolean, false) then
    perform rush.application_receipt_enqueue(result->>'applicationId');
  end if;
  return result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_application_reliable"(text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."submit_application_reliable"(text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.submit_application_reliable(text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.submit_application_reliable(text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text) FROM service_role;
