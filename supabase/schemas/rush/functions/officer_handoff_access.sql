CREATE OR REPLACE FUNCTION rush.officer_handoff_access (
  person uuid
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  'roles',coalesce((select jsonb_agg(jsonb_build_object('cycleId',c.id,'cycleName',c.name,'role',m.role::text) order by c.name, c.id, m.role::text)
   from rush.memberships m join rush.rush_cycles c on c.id=m.cycle_id
   where m.user_id=person and m.active and m.role<>'MEMBER'),'[]'::jsonb),
  'reviewerGrants',coalesce((select jsonb_agg(jsonb_build_object('cycleId',c.id,'cycleName',c.name,'tool',r.kind) order by c.name, c.id, r.kind)
   from rush.member_tool_reviewers r join rush.rush_cycles c on c.id=r.cycle_id
   where r.user_id=person),'[]'::jsonb));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."officer_handoff_access"(uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."officer_handoff_access"(uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.officer_handoff_access(uuid) FROM authenticated;
