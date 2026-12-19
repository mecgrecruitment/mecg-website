CREATE OR REPLACE FUNCTION rush.staffing_plan (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if target_cycle_id is null or not rush.staffing_is_board(target_cycle_id) then
  raise exception 'Board access required' using errcode='42501'; end if;
 return jsonb_build_object(
  'cycleId',target_cycle_id,
  'projects',coalesce((select jsonb_agg(jsonb_build_object('id',pr.id,'title',pr.title,'semester',pr.semester,
    'staffCount',(select count(*) from rush.project_members pm where pm.project_id=pr.id)) order by pr.sort_order, pr.title, pr.id)
   from rush.projects pr),'[]'::jsonb),
  'members',coalesce((
   with people as (
    select p.id, p.display_name, array_agg(distinct m.role::text order by m.role::text) as roles
    from rush.memberships m join rush.profiles p on p.id=m.user_id
    where m.cycle_id=target_cycle_id and m.active and p.active
    group by p.id, p.display_name
    having bool_or(m.role<>'PANEL'))
   select jsonb_agg(jsonb_build_object('userId',pe.id,'name',pe.display_name,'roles',to_jsonb(pe.roles),
     'staffedProjectIds',coalesce((select jsonb_agg(pm.project_id order by pm.project_id) from rush.project_members pm where pm.user_id=pe.id),'[]'::jsonb))
     || rush.staffing_availability_json(target_cycle_id, pe.id) order by pe.display_name, pe.id)
   from people pe),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."staffing_plan"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."staffing_plan"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.staffing_plan(text) FROM authenticated;
