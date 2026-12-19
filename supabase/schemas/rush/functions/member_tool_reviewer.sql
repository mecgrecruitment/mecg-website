CREATE OR REPLACE FUNCTION rush.member_tool_reviewer (
  c text,
  k text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select rush.member_tool_access(c,k) and exists(select 1 from rush.member_tool_reviewers r where r.cycle_id=c and r.kind=k and r.user_id=rush.actor_id());
$function$;

GRANT EXECUTE ON FUNCTION "rush"."member_tool_reviewer"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."member_tool_reviewer"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.member_tool_reviewer(text, text) FROM authenticated;
