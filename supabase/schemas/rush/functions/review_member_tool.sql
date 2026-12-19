CREATE OR REPLACE FUNCTION rush.review_member_tool (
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
declare r rush.member_tool_records%rowtype; key_name text; verification text:=payload->>'verification'; sharing text:=payload->>'sharing';
begin
 if not rush.member_tool_reviewer(c,k) then raise exception 'Explicit tool reviewer access required' using errcode='42501'; end if;
 if k='pipeline' then raise exception 'Pipeline uses stage evidence, not review clearance' using errcode='22023'; end if;
 if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid review' using errcode='22023'; end if;
 if exists(select 1 from jsonb_object_keys(payload) key where key not in ('verification','sharing','note','source','scope')) then raise exception 'Unknown review field' using errcode='22023'; end if;
 foreach key_name in array array['verification','sharing','note','source','scope'] loop
  if jsonb_typeof(payload->key_name) is distinct from 'string' or length(payload->>key_name)>(case when key_name='source' then 1000 else 4000 end) then raise exception 'Invalid review fields' using errcode='22023'; end if;
 end loop;
 if verification not in ('Pending','Needs changes','Verified') or sharing not in ('Restricted','Cleared for specified use','Withdrawn')
 or (verification<>'Pending' and trim(payload->>'note')='')
 or (payload->>'source'<>'' and (payload->>'source' !~ '^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?([/?#][^[:space:]]*)?$' or payload->>'source' ~ '^https://[^/]*@'))
 or (sharing='Cleared for specified use' and (verification<>'Verified' or payload->>'source'='' or trim(payload->>'scope')=''))
 then raise exception 'Review needs supporting notes and a permission source/scope for clearance' using errcode='22023'; end if;
 if expected_revision is null then raise exception 'Revision required' using errcode='22023'; end if;
 select * into r from rush.member_tool_records where id=record_id and cycle_id=c and kind=k for update;
 if not found then raise exception 'Record unavailable' using errcode='42501'; end if;
 if r.owner_id=rush.actor_id() then raise exception 'A different reviewer must verify your work' using errcode='42501'; end if;
 if r.revision<>expected_revision then raise exception 'Record changed. Reload before reviewing.' using errcode='55000'; end if;
 if verification<>'Pending' or sharing='Cleared for specified use' then
  begin perform rush.validate_member_tool_content(k,r.content);
  exception when sqlstate '22023' then raise exception 'The owner must complete this draft before review' using errcode='22023'; end;
 end if;
 update rush.member_tool_records set review=(payload - 'reviewerId') || jsonb_build_object('reviewerId',rush.actor_id()),revision=revision+1,updated_at=now()
 where id=record_id returning * into r;
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(rush.actor_id(),c,'MEMBER_TOOL_REVIEWED','MemberTool',record_id::text,jsonb_build_object('kind',k,'revision',r.revision));
 return to_jsonb(r);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."review_member_tool"(text, text, uuid, integer, jsonb) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."review_member_tool"(text, text, uuid, integer, jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.review_member_tool(text, text, uuid, integer, jsonb) FROM authenticated;
