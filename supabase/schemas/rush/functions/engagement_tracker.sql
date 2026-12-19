CREATE OR REPLACE FUNCTION rush.engagement_tracker()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare board boolean := rush.engagement_is_board();
begin
 if not exists(select 1 from rush.memberships m join rush.profiles p on p.id=m.user_id where m.user_id=rush.actor_id() and m.active and p.active) then
  raise exception 'Membership required' using errcode='42501'; end if;
 return jsonb_build_object('canManage',board,'projects',coalesce((
  select jsonb_agg(rush.engagement_delivery_json(pr.id) order by pr.sort_order, pr.title)
  from rush.projects pr where board or rush.engagement_is_lead(pr.id)),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."engagement_tracker"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."engagement_tracker"() FROM PUBLIC;
