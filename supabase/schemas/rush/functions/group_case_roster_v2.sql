CREATE OR REPLACE FUNCTION rush.group_case_roster_v2 (
  target_round_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare roster jsonb; groups jsonb;
begin
  roster:=rush.group_case_roster(target_round_id);
  select coalesce(jsonb_agg(group_item || jsonb_build_object('applicants',(
    select coalesce(jsonb_agg(applicant || jsonb_build_object('revision',(
      select state.revision from rush.group_case_write_revisions state
      where state.round_id=target_round_id and state.application_id=applicant->>'applicationId' and state.evaluator_id=rush.actor_id()
    )) order by applicant_position),'[]'::jsonb)
    from jsonb_array_elements(group_item->'applicants') with ordinality applicants(applicant,applicant_position)
  )) order by group_position),'[]'::jsonb) into groups
  from jsonb_array_elements(roster->'groups') with ordinality grouped(group_item,group_position);
  return roster || jsonb_build_object('groups',groups);
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."group_case_roster_v2"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."group_case_roster_v2"(text) FROM PUBLIC;
