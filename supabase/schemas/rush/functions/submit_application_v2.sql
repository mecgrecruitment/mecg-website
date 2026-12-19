CREATE OR REPLACE FUNCTION rush.submit_application_v2 (
  expected_revision   uuid,
  cycle_id            text,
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
  v_detail text;
begin
  begin
    return rush.cmd_submit_application(gen_random_uuid(), expected_revision, cycle_id, applicant_name,
      applicant_contact, preferred_name, phone, class_year, major, linkedin_url, resume_storage_path,
      answers, consent, uniqname, college, grad_term, accessibility_notes);
  exception when sqlstate '40001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    return v_detail::jsonb;
  end;
end;
$function$;

GRANT EXECUTE
  ON FUNCTION "rush"."submit_application_v2"(uuid, text, text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text)
  TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_application_v2"(uuid, text, text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text) FROM PUBLIC;
