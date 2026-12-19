CREATE OR REPLACE FUNCTION rush.save_officer_handoff (
  target_id         uuid,
  expected_revision integer,
  payload           jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
 actor uuid := rush.actor_id();
 old rush.officer_handoffs%rowtype;
 h rush.officer_handoffs%rowtype;
 uuid_pattern constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
 outgoing uuid; incoming uuid; due date;
 items jsonb; item jsonb; pos integer; item_id uuid;
 old_items jsonb; new_items jsonb;
 kept uuid[] := '{}';
 total integer; done_count integer;
 changed text[] := '{}';
begin
 if not rush.officer_handoff_is_board() then raise exception 'Board access required' using errcode='42501'; end if;
 if expected_revision is null or expected_revision<0 or (target_id is null and expected_revision<>0) or (target_id is not null and expected_revision<1) then
  raise exception 'Invalid revision' using errcode='22023'; end if;
 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) k where k not in ('roleTitle','outgoingId','incomingId','dueOn','status','notes','items'))
  or (select count(*) from jsonb_object_keys(payload))<>7 then
  raise exception 'Invalid handoff form' using errcode='22023'; end if;
 if jsonb_typeof(payload->'roleTitle') is distinct from 'string' or char_length(payload->>'roleTitle') not between 1 and 80 or payload->>'roleTitle'<>btrim(payload->>'roleTitle') then
  raise exception 'Name the role being handed over (up to 80 characters)' using errcode='22023'; end if;
 if coalesce(payload->>'status','') not in ('OPEN','COMPLETE','CANCELLED')
  or jsonb_typeof(payload->'notes') is distinct from 'string' or char_length(payload->>'notes')>2000 or payload->>'notes'<>btrim(payload->>'notes') then
  raise exception 'Check the handoff fields' using errcode='22023'; end if;
 if jsonb_typeof(payload->'outgoingId') is distinct from 'string' or payload->>'outgoingId' !~ uuid_pattern then
  raise exception 'Choose the outgoing officer' using errcode='22023'; end if;
 outgoing := (payload->>'outgoingId')::uuid;
 if jsonb_typeof(payload->'incomingId')='string' and payload->>'incomingId' ~ uuid_pattern then incoming := (payload->>'incomingId')::uuid;
 elsif jsonb_typeof(payload->'incomingId') is distinct from 'null' then raise exception 'Choose the incoming officer' using errcode='22023'; end if;
 if incoming=outgoing then raise exception 'The incoming officer must be someone other than the outgoing officer' using errcode='22023'; end if;
 if jsonb_typeof(payload->'dueOn')='string' then
  if payload->>'dueOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Check the due date' using errcode='22023'; end if;
  begin due := (payload->>'dueOn')::date;
  exception when others then raise exception 'Check the due date' using errcode='22023'; end;
 elsif jsonb_typeof(payload->'dueOn') is distinct from 'null' then raise exception 'Check the due date' using errcode='22023'; end if;

 items := payload->'items';
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>40 then
  raise exception 'A handoff holds up to 40 checklist items' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(item) is distinct from 'object'
   or exists(select 1 from jsonb_object_keys(item) k where k not in ('id','kind','label','detail','done')) or (select count(*) from jsonb_object_keys(item))<>5
   or not (jsonb_typeof(item->'id')='null' or (jsonb_typeof(item->'id')='string' and item->>'id' ~ uuid_pattern))
   or coalesce(item->>'kind','') not in ('ACCOUNT','ACCESS','OPEN_ITEM')
   or jsonb_typeof(item->'label') is distinct from 'string' or char_length(item->>'label') not between 1 and 200 or item->>'label'<>btrim(item->>'label')
   or jsonb_typeof(item->'detail') is distinct from 'string' or char_length(item->>'detail')>1000 or item->>'detail'<>btrim(item->>'detail')
   or jsonb_typeof(item->'done') is distinct from 'boolean' then
   raise exception 'Check the checklist items' using errcode='22023'; end if;
 end loop;
 if (select count(*) from jsonb_array_elements(items) e where e->>'id' is not null)
  <>(select count(distinct (e->>'id')::uuid) from jsonb_array_elements(items) e where e->>'id' is not null) then
  raise exception 'Check the checklist items' using errcode='22023'; end if;
 total := jsonb_array_length(items);
 done_count := (select count(*) from jsonb_array_elements(items) e where (e->>'done')::boolean);
 if payload->>'status'='COMPLETE' and (incoming is null or done_count<total) then
  raise exception 'A handoff is complete only when it names the incoming officer and every item is ticked' using errcode='22023'; end if;

 if target_id is not null then
  select * into old from rush.officer_handoffs where id=target_id for update;
  if not found then raise exception 'Handoff not found' using errcode='P0002'; end if;
  if old.revision<>expected_revision then raise exception 'This handoff changed since you opened it. Reload before saving.' using errcode='55000'; end if;
  if exists(select 1 from jsonb_array_elements(items) e where e->>'id' is not null
   and not exists(select 1 from rush.officer_handoff_items i where i.handoff_id=target_id and i.id=(e->>'id')::uuid)) then
   raise exception 'A checklist item changed since you opened it. Reload before saving.' using errcode='55000'; end if;
 elsif exists(select 1 from jsonb_array_elements(items) e where e->>'id' is not null) then
  raise exception 'Check the checklist items' using errcode='22023';
 end if;
 -- The outgoing and incoming officer must be people who can be chosen now,
 -- unless the handoff already names them (an officer may have left since).
 if not rush.officer_handoff_eligible(outgoing) and outgoing is distinct from old.outgoing_id then
  raise exception 'Choose the outgoing officer from current members' using errcode='22023'; end if;
 if incoming is not null and not rush.officer_handoff_eligible(incoming) and incoming is distinct from old.incoming_id then
  raise exception 'Choose the incoming officer from current members' using errcode='22023'; end if;

 if target_id is null then
  insert into rush.officer_handoffs(role_title,outgoing_id,incoming_id,due_on,status,notes,completed_at,created_by,updated_by)
  values(payload->>'roleTitle',outgoing,incoming,due,payload->>'status',payload->>'notes',
   case when payload->>'status'='COMPLETE' then now() end,actor,actor)
  returning * into h;
  insert into rush.officer_handoff_items(handoff_id,position,kind,label,detail,done_at,done_by)
  select h.id,e.ordinality,e.value->>'kind',e.value->>'label',e.value->>'detail',
   case when (e.value->>'done')::boolean then now() end,case when (e.value->>'done')::boolean then actor end
  from jsonb_array_elements(items) with ordinality e;
  insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
  values(actor,'OFFICER_HANDOFF_CREATED','OfficerHandoff',h.id::text,jsonb_build_object('status',h.status,'outgoingId',h.outgoing_id,'incomingId',h.incoming_id,
   'dueOn',h.due_on,'items',total,'done',done_count,'revision',h.revision));
  return rush.officer_handoff_json(h);
 end if;

 old_items := coalesce((select jsonb_agg(jsonb_build_object('id',i.id::text,'kind',i.kind,'label',i.label,'detail',i.detail,'done',i.done_at is not null) order by i.position)
  from rush.officer_handoff_items i where i.handoff_id=target_id),'[]'::jsonb);
 -- Ids compare as uuids, so letter case in the payload is not a change.
 new_items := coalesce((select jsonb_agg(jsonb_build_object('id',((e->>'id')::uuid)::text,'kind',e->>'kind','label',e->>'label','detail',e->>'detail','done',(e->>'done')::boolean) order by o)
  from jsonb_array_elements(items) with ordinality t(e,o)),'[]'::jsonb);
 if old.role_title<>payload->>'roleTitle' then changed := array_append(changed,'roleTitle'); end if;
 if old.outgoing_id<>outgoing then changed := array_append(changed,'outgoing'); end if;
 if old.incoming_id is distinct from incoming then changed := array_append(changed,'incoming'); end if;
 if old.due_on is distinct from due then changed := array_append(changed,'dueOn'); end if;
 if old.status<>payload->>'status' then changed := array_append(changed,'status'); end if;
 if old.notes<>payload->>'notes' then changed := array_append(changed,'notes'); end if;
 if old_items<>new_items then changed := array_append(changed,'items'); end if;
 -- Saving an unchanged form is not a new revision and leaves no audit entry.
 if cardinality(changed)=0 then return rush.officer_handoff_json(old); end if;

 update rush.officer_handoffs set role_title=payload->>'roleTitle', outgoing_id=outgoing, incoming_id=incoming, due_on=due,
  status=payload->>'status', notes=payload->>'notes',
  completed_at=case when payload->>'status'<>'COMPLETE' then null when old.status='COMPLETE' then old.completed_at else now() end,
  revision=revision+1, updated_at=now(), updated_by=actor
  where id=target_id returning * into h;
 -- Positions are deferred-unique, so items can be renumbered in place.
 pos := 0;
 for item in select value from jsonb_array_elements(items) loop
  pos := pos+1;
  if item->>'id' is null then
   insert into rush.officer_handoff_items(handoff_id,position,kind,label,detail,done_at,done_by)
   values(target_id,pos,item->>'kind',item->>'label',item->>'detail',
    case when (item->>'done')::boolean then now() end,case when (item->>'done')::boolean then actor end)
   returning id into item_id;
  else
   item_id := (item->>'id')::uuid;
   -- A tick keeps its original time and person; unticking clears both.
   update rush.officer_handoff_items i set position=pos, kind=item->>'kind', label=item->>'label', detail=item->>'detail',
    done_at=case when not (item->>'done')::boolean then null else coalesce(i.done_at,now()) end,
    done_by=case when not (item->>'done')::boolean then null when i.done_at is null then actor else i.done_by end
    where i.id=item_id and i.handoff_id=target_id;
  end if;
  kept := array_append(kept,item_id);
 end loop;
 delete from rush.officer_handoff_items i where i.handoff_id=target_id and not (i.id=any(kept));
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'OFFICER_HANDOFF_UPDATED','OfficerHandoff',h.id::text,jsonb_build_object('status',h.status,'outgoingId',h.outgoing_id,'incomingId',h.incoming_id,
  'dueOn',h.due_on,'items',total,'done',done_count,'revision',h.revision,'changed',to_jsonb(changed)));
 return rush.officer_handoff_json(h);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_officer_handoff"(uuid, integer, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_officer_handoff"(uuid, integer, jsonb) FROM PUBLIC;
