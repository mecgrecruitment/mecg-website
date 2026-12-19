CREATE OR REPLACE FUNCTION rush.hash_stage_rule (
  stage text
)
  RETURNS TABLE (
    ballot_statuses rush.application_status[],
    pass_status     rush.application_status,
    voter_roles     rush.member_role[]
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select r.ballot_statuses, r.pass_status, r.voter_roles
  from (values
    ('APPLICATION',
      array['SUBMITTED', 'ELIGIBLE']::rush.application_status[],
      'INVITED'::rush.application_status,
      array['BOARD', 'RECRUITMENT_COMMITTEE', 'OWNER']::rush.member_role[]),
    ('SPEED_DATING',
      array['INVITED']::rush.application_status[],
      'GROUP_CASE'::rush.application_status,
      array['MEMBER', 'BOARD', 'PANEL', 'OWNER', 'RECRUITMENT_COMMITTEE']::rush.member_role[]),
    ('GROUP_CASE',
      array['GROUP_CASE']::rush.application_status[],
      'IN_PROCESS'::rush.application_status,
      array['MEMBER', 'BOARD', 'PANEL', 'OWNER', 'RECRUITMENT_COMMITTEE']::rush.member_role[]),
    ('FINAL',
      array['SUBMITTED', 'NEEDS_INFO', 'ELIGIBLE', 'INVITED', 'GROUP_CASE', 'IN_PROCESS',
            'FINAL_REVIEW', 'OFFERED', 'WAITLISTED', 'REJECTED']::rush.application_status[],
      null::rush.application_status,
      array['MEMBER', 'BOARD', 'PANEL', 'OWNER', 'RECRUITMENT_COMMITTEE']::rush.member_role[])
  ) as r(stage_name, ballot_statuses, pass_status, voter_roles)
  where r.stage_name = stage;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."hash_stage_rule"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."hash_stage_rule"(text) FROM PUBLIC;
