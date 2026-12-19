CREATE OR REPLACE FUNCTION rush.member_tool_workspace (
  c text,
  k text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if not rush.member_tool_access(c,k) then raise exception 'Membership required' using errcode='42501'; end if;
 return jsonb_build_object('canReview',rush.member_tool_reviewer(c,k),
 'canManageAccess',rush.has_cycle_role(c,array['OWNER']::rush.member_role[]),
 'records',coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('owner_name',(select p.display_name from rush.profiles p where p.id=r.owner_id)) order by r.updated_at desc) from rush.member_tool_records r
 where r.cycle_id=c and r.kind=k and (r.owner_id=rush.actor_id() or rush.member_tool_reviewer(c,k))),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."member_tool_workspace"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."member_tool_workspace"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.member_tool_workspace(text, text) FROM authenticated;
