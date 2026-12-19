CREATE OR REPLACE FUNCTION rush.save_member_tool (
  c                 text,
  k                 text,
  record_id         uuid,
  expected_revision integer,
  payload           jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare r rush.member_tool_records%rowtype; actor uuid:=rush.actor_id();
begin
 if not rush.member_tool_access(c,k) then raise exception 'Membership required' using errcode='42501'; end if;
 perform rush.validate_member_tool_content(k,payload);
 if expected_revision is null or expected_revision<0 or record_id is null then raise exception 'Invalid revision or record ID' using errcode='22023'; end if;
 if expected_revision=0 then
  -- Client-selected ID makes a retry after a lost response idempotent.
  insert into rush.member_tool_records(id,cycle_id,kind,owner_id,content) values(record_id,c,k,actor,payload) on conflict(id) do nothing;
  select * into r from rush.member_tool_records where id=record_id for update;
  if r.cycle_id<>c or r.kind<>k or r.owner_id<>actor then raise exception 'Record unavailable' using errcode='42501'; end if;
  if r.content<>payload or r.revision<>1 then raise exception 'Record changed. Reload before saving.' using errcode='55000'; end if;
 else
  select * into r from rush.member_tool_records where id=record_id and cycle_id=c and kind=k for update;
  if not found or (r.owner_id<>actor and not rush.member_tool_reviewer(c,k)) then raise exception 'Record unavailable' using errcode='42501'; end if;
  if r.revision<>expected_revision then raise exception 'Record changed. Reload before saving.' using errcode='55000'; end if;
  update rush.member_tool_records set content=payload,revision=revision+1,updated_at=now(),
   review='{"verification":"Pending","sharing":"Restricted","note":"","source":"","scope":"","reviewerId":null}'::jsonb
   where id=record_id returning * into r;
 end if;
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(actor,c,'MEMBER_TOOL_SAVED','MemberTool',record_id::text,jsonb_build_object('kind',k,'revision',r.revision));
 return to_jsonb(r);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_member_tool"(text, text, uuid, integer, jsonb) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_member_tool"(text, text, uuid, integer, jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.save_member_tool(text, text, uuid, integer, jsonb) FROM authenticated;
