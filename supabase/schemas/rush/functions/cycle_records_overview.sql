CREATE OR REPLACE FUNCTION rush.cycle_records_overview (
  c text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare cycle_row rush.rush_cycles%rowtype;
begin
 if not rush.has_cycle_role(c,array['OWNER']::rush.member_role[]) then raise exception 'Owner access required' using errcode='42501'; end if;
 select * into cycle_row from rush.rush_cycles where id=c;
 if not found then raise exception 'Cycle not found' using errcode='P0002'; end if;
 return jsonb_build_object(
  'cycle', jsonb_build_object('id',cycle_row.id,'name',cycle_row.name,'status',cycle_row.status,'archivedAt',rush.cycle_archived_at(c)),
  'tools', (select jsonb_agg(jsonb_build_object('kind',k,'records',(select count(*) from rush.member_tool_records r where r.cycle_id=c and r.kind=k),
    'full', exists(select 1 from rush.member_tool_reviewers g where g.cycle_id=c and g.kind=k and g.user_id=rush.actor_id())) order by ord)
   from unnest(array['pipeline','evidence','lab']) with ordinality as t(k,ord)),
  'projects', (select count(*) from rush.projects),
  'lastExportAt', (select max(e.created_at) from rush.audit_events e where e.cycle_id=c and e.action='CYCLE_RECORDS_EXPORTED'),
  'exportedSinceClose', rush.cycle_export_since_close(c));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cycle_records_overview"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cycle_records_overview"(text) FROM PUBLIC;
