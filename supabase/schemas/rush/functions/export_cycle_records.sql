CREATE OR REPLACE FUNCTION rush.export_cycle_records (
  c       text,
  section text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid:=rush.actor_id(); full_kinds text[]; result jsonb; cycle_row rush.rush_cycles%rowtype;
begin
 if not rush.has_cycle_role(c,array['OWNER']::rush.member_role[]) then raise exception 'Owner access required' using errcode='42501'; end if;
 if section is null or section not in ('all','records','projects') then raise exception 'Unknown export' using errcode='22023'; end if;
 select * into cycle_row from rush.rush_cycles where id=c;
 if not found then raise exception 'Cycle not found' using errcode='P0002'; end if;
 select coalesce(array_agg(g.kind order by g.kind),'{}') into full_kinds from rush.member_tool_reviewers g where g.cycle_id=c and g.user_id=actor;
 result:=jsonb_build_object(
  'format','mecg-cycle-records/1',
  'exportedAt',now(),
  'cycle',jsonb_build_object('id',cycle_row.id,'name',cycle_row.name,'status',cycle_row.status),
  'fullContentTools',to_jsonb(full_kinds),
  'memberToolRecords',coalesce((select jsonb_agg(jsonb_build_object(
    'id',r.id,'kind',r.kind,'ownerId',r.owner_id,'ownerName',(select p.display_name from rush.profiles p where p.id=r.owner_id),
    'revision',r.revision,'createdAt',r.created_at,'updatedAt',r.updated_at,
    'verification',r.review->>'verification','sharing',r.review->>'sharing',
    'contentWithheld',not (r.kind=any(full_kinds)),
    'content',case when r.kind=any(full_kinds) then r.content end,
    'review',case when r.kind=any(full_kinds) then r.review end) order by r.kind, r.created_at, r.id)
   from rush.member_tool_records r where r.cycle_id=c),'[]'::jsonb),
  'reviewerGrants',coalesce((select jsonb_agg(jsonb_build_object('kind',g.kind,'userId',g.user_id,'name',(select p.display_name from rush.profiles p where p.id=g.user_id)) order by g.kind, g.user_id)
   from rush.member_tool_reviewers g where g.cycle_id=c),'[]'::jsonb),
  'projects',coalesce((select jsonb_agg(to_jsonb(pr) order by pr.sort_order, pr.id) from rush.projects pr),'[]'::jsonb),
  'projectMembers',coalesce((select jsonb_agg(jsonb_build_object('projectId',pm.project_id,'userId',pm.user_id,'name',(select p.display_name from rush.profiles p where p.id=pm.user_id),'roleLabel',pm.role_label) order by pm.project_id, pm.user_id)
   from rush.project_members pm),'[]'::jsonb));
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(actor,c,'CYCLE_RECORDS_EXPORTED','RushCycle',c,jsonb_build_object(
  'memberToolRecords',jsonb_array_length(result->'memberToolRecords'),
  'projects',jsonb_array_length(result->'projects'),
  'fullContentTools',to_jsonb(full_kinds),'section',section));
 return result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."export_cycle_records"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."export_cycle_records"(text, text) FROM PUBLIC;
