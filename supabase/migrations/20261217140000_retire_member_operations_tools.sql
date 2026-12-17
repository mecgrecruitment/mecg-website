-- Retire the live tools while keeping their tables and existing reviewer grants
-- for historical records. Cycle Records still enforces its existing export rules.
revoke execute on function
  rush.member_tool_workspace(text,text),
  rush.save_member_tool(text,text,uuid,integer,jsonb),
  rush.review_member_tool(text,text,uuid,integer,jsonb),
  rush.set_member_tool_reviewer(text,text,uuid,boolean),
  rush.pipeline_rollup(text),
  rush.my_staffing_availability(text),
  rush.save_my_staffing_availability(text,integer,integer,jsonb,jsonb,text),
  rush.staffing_plan(text)
from public, anon, authenticated;

-- Client feedback stays on the project. Stop creating duplicate evidence drafts.
create or replace function rush.submit_client_feedback(raw_token text, payload jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare f rush.client_feedback%rowtype; d rush.project_delivery%rowtype;
 feedback_project_id text; digest text := rush.client_feedback_digest(raw_token);
 sat int; rehire text; quote_text text; credit text; scope text; quote_ok boolean; logo_ok boolean;
begin
 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) k where k not in ('satisfaction','wouldRehire','quote','attribution','quotePermission','logoPermission','permissionScope'))
  or jsonb_typeof(payload->'satisfaction') is distinct from 'number'
  or jsonb_typeof(payload->'wouldRehire') is distinct from 'string'
  or jsonb_typeof(payload->'quote') is distinct from 'string' or jsonb_typeof(payload->'attribution') is distinct from 'string'
  or jsonb_typeof(payload->'permissionScope') is distinct from 'string'
  or jsonb_typeof(payload->'quotePermission') is distinct from 'boolean' or jsonb_typeof(payload->'logoPermission') is distinct from 'boolean' then
  raise exception 'Check the feedback form' using errcode='22023'; end if;
 if payload->>'satisfaction' !~ '^[1-5]$' then raise exception 'Choose a satisfaction rating from 1 to 5' using errcode='22023'; end if;
 sat := (payload->>'satisfaction')::int;
 rehire := payload->>'wouldRehire';
 quote_text := btrim(payload->>'quote',E' \t\r\n\f\v'); credit := btrim(payload->>'attribution',E' \t\r\n\f\v');
 scope := btrim(payload->>'permissionScope',E' \t\r\n\f\v');
 quote_ok := (payload->>'quotePermission')::boolean; logo_ok := (payload->>'logoPermission')::boolean;
 if rehire not in ('YES','MAYBE','NO') then raise exception 'Say whether you would work with MECG again' using errcode='22023'; end if;
 if char_length(quote_text)>1000 or char_length(credit)>200 or char_length(scope)>1000 then raise exception 'Shorten your answers' using errcode='22023'; end if;
 if quote_ok and quote_text='' then raise exception 'Add the quote you are allowing us to use' using errcode='22023'; end if;
 if (quote_ok or logo_ok) and scope='' then raise exception 'Say where and how we may use it' using errcode='22023'; end if;

 -- Link creation locks delivery before feedback. Identify the project without a
 -- lock, then lock in the same order and re-check the token after waiting.
 select project_id into feedback_project_id from rush.client_feedback where token_digest=digest;
 select * into d from rush.project_delivery where project_id=feedback_project_id for update;
 select * into f from rush.client_feedback
  where project_id=feedback_project_id and token_digest=digest for update;
 if not found or f.submitted_at is not null or f.expires_at<=now() then
  raise exception 'This feedback link has expired or was already used' using errcode='P0002'; end if;
 -- Recheck that the closed project still has an eligible staffed lead.
 if d.project_id is null or d.status<>'CLOSED' or not exists(select 1 from rush.project_members pm
  join rush.memberships m on m.user_id=pm.user_id join rush.profiles p on p.id=pm.user_id
  where pm.project_id=d.project_id and pm.user_id=d.lead_id and m.cycle_id=f.cycle_id
   and m.active and p.active and m.role in ('MEMBER','BOARD','PANEL','OWNER') for key share of pm) then
  raise exception 'This feedback link is no longer active. Ask your MECG contact for a new one.' using errcode='55000'; end if;

 update rush.client_feedback set token_digest=null, submitted_at=now(), satisfaction=sat, would_rehire=rehire,
  quote=quote_text, attribution=credit, quote_permission=quote_ok, logo_permission=logo_ok, permission_scope=scope,
  lead_id=d.lead_id
  where project_id=f.project_id;
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(null,f.cycle_id,'CLIENT_FEEDBACK_SUBMITTED','Project',f.project_id,
  jsonb_build_object('leadId',d.lead_id,'quotePermission',quote_ok,'logoPermission',logo_ok,'hasQuote',quote_text<>''));
 return true;
end; $$;
