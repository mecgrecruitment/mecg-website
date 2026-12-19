CREATE OR REPLACE FUNCTION rush.member_tool_access (
  c text,
  k text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select coalesce(k in ('pipeline','evidence'),false) and (
 rush.has_cycle_role(c,array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
 or (rush.has_cycle_role(c,array['RECRUITMENT_COMMITTEE']::rush.member_role[])
 and exists(select 1 from rush.rush_cycles rc where rc.id=c and rc.status not in ('CLOSED','ARCHIVED'))));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."member_tool_access"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."member_tool_access"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.member_tool_access(text, text) FROM authenticated;
