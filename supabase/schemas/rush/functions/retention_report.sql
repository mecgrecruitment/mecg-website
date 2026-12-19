CREATE OR REPLACE FUNCTION rush.retention_report()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if not rush.is_any_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 return jsonb_build_object('generatedAt',now(),'categories',(select jsonb_agg(jsonb_build_object(
  'category',rp.category,'keepMonths',rp.keep_months,'revision',rp.revision,'updatedAt',rp.updated_at,
  'eligible',case when rp.keep_months is null then null
   when rp.category='member_tool_records' then (select count(*) from rush.member_tool_records r
    where rush.cycle_archived_at(r.cycle_id) < now() - make_interval(months=>rp.keep_months))
   else (select count(*) from rush.audit_events a where a.created_at < now() - make_interval(months=>rp.keep_months)) end,
  'byCycle',case when rp.keep_months is not null and rp.category='member_tool_records' then coalesce((select jsonb_agg(jsonb_build_object(
    'cycleId',x.cycle_id,'cycleName',x.name,'archivedAt',x.archived_at,'records',x.records) order by x.archived_at, x.cycle_id) from (
     select r.cycle_id, rc.name, rush.cycle_archived_at(r.cycle_id) archived_at, count(*) records
     from rush.member_tool_records r join rush.rush_cycles rc on rc.id=r.cycle_id
     where rush.cycle_archived_at(r.cycle_id) < now() - make_interval(months=>rp.keep_months)
     group by r.cycle_id, rc.name) x),'[]'::jsonb) end) order by rp.category)
  from rush.retention_policies rp));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."retention_report"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."retention_report"() FROM PUBLIC;
