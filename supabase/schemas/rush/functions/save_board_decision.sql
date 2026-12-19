CREATE OR REPLACE FUNCTION rush.save_board_decision (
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
 old rush.board_decisions%rowtype;
 d rush.board_decisions%rowtype;
 decided date;
 votes jsonb;
 v_for integer; v_against integer; v_abstain integer;
 changed text[] := '{}';
begin
 if not rush.decision_log_is_board() then raise exception 'Board access required' using errcode='42501'; end if;
 if expected_revision is null or expected_revision<0 or (target_id is null and expected_revision<>0) or (target_id is not null and expected_revision<1) then
  raise exception 'Invalid revision' using errcode='22023'; end if;
 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) k where k not in ('decidedOn','title','category','outcome','summary','votes','minutesUrl'))
  or (select count(*) from jsonb_object_keys(payload))<>7 then
  raise exception 'Invalid decision form' using errcode='22023'; end if;
 if jsonb_typeof(payload->'decidedOn') is distinct from 'string' or payload->>'decidedOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
  raise exception 'Give the date of the decision' using errcode='22023'; end if;
 begin decided := (payload->>'decidedOn')::date;
 exception when others then raise exception 'Give the date of the decision' using errcode='22023'; end;
 if jsonb_typeof(payload->'title') is distinct from 'string' or char_length(payload->>'title') not between 1 and 200 or payload->>'title'<>btrim(payload->>'title')
  or coalesce(payload->>'category','') not in ('MEMBERSHIP','RECRUITMENT','FINANCE','CLIENTS','OPERATIONS','POLICY','OTHER')
  or coalesce(payload->>'outcome','') not in ('APPROVED','REJECTED','DEFERRED','NOTED','WITHDRAWN')
  or jsonb_typeof(payload->'summary') is distinct from 'string' or char_length(payload->>'summary')>2000 or payload->>'summary'<>btrim(payload->>'summary')
  or jsonb_typeof(payload->'minutesUrl') is distinct from 'string'
  or (payload->>'minutesUrl'<>'' and (char_length(payload->>'minutesUrl')>500 or payload->>'minutesUrl' !~ '^https://[^[:space:]]+$')) then
  raise exception 'Check the decision fields' using errcode='22023'; end if;
 votes := payload->'votes';
 if jsonb_typeof(votes)='object' then
  if exists(select 1 from jsonb_object_keys(votes) k where k not in ('for','against','abstain')) or (select count(*) from jsonb_object_keys(votes))<>3
   -- CASE keeps the cast behind the shape check; OR does not fix evaluation order.
   or exists(select 1 from jsonb_each(votes) e where case when jsonb_typeof(e.value)='number' and e.value::text ~ '^[0-9]{1,3}$' then e.value::text::integer>200 else true end) then
   raise exception 'Vote counts must be whole numbers from 0 to 200' using errcode='22023'; end if;
  v_for := (votes->>'for')::integer; v_against := (votes->>'against')::integer; v_abstain := (votes->>'abstain')::integer;
 elsif jsonb_typeof(votes) is distinct from 'null' then
  raise exception 'Vote counts must be whole numbers from 0 to 200' using errcode='22023';
 end if;

 if target_id is null then
  insert into rush.board_decisions(decided_on,title,category,outcome,summary,votes_for,votes_against,votes_abstain,minutes_url,created_by,updated_by)
  values(decided,payload->>'title',payload->>'category',payload->>'outcome',payload->>'summary',v_for,v_against,v_abstain,payload->>'minutesUrl',actor,actor)
  returning * into d;
  insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
  values(actor,'BOARD_DECISION_RECORDED','BoardDecision',d.id::text,jsonb_build_object('decidedOn',d.decided_on,'category',d.category,'outcome',d.outcome,
   'votes',case when d.votes_for is null then null else jsonb_build_object('for',d.votes_for,'against',d.votes_against,'abstain',d.votes_abstain) end,
   'hasMinutes',d.minutes_url<>'','revision',d.revision));
  return rush.board_decision_json(d);
 end if;

 select * into old from rush.board_decisions where id=target_id for update;
 if not found then raise exception 'Decision not found' using errcode='P0002'; end if;
 if old.revision<>expected_revision then raise exception 'This decision changed since you opened it. Reload before saving.' using errcode='55000'; end if;
 if old.decided_on<>decided then changed := array_append(changed,'decidedOn'); end if;
 if old.title<>payload->>'title' then changed := array_append(changed,'title'); end if;
 if old.category<>payload->>'category' then changed := array_append(changed,'category'); end if;
 if old.outcome<>payload->>'outcome' then changed := array_append(changed,'outcome'); end if;
 if old.summary<>payload->>'summary' then changed := array_append(changed,'summary'); end if;
 if old.votes_for is distinct from v_for or old.votes_against is distinct from v_against or old.votes_abstain is distinct from v_abstain then changed := array_append(changed,'votes'); end if;
 if old.minutes_url<>payload->>'minutesUrl' then changed := array_append(changed,'minutesUrl'); end if;
 -- Saving an unchanged form is not a new revision and leaves no audit entry.
 if cardinality(changed)=0 then return rush.board_decision_json(old); end if;
 update rush.board_decisions set decided_on=decided, title=payload->>'title', category=payload->>'category', outcome=payload->>'outcome',
  summary=payload->>'summary', votes_for=v_for, votes_against=v_against, votes_abstain=v_abstain, minutes_url=payload->>'minutesUrl',
  revision=revision+1, updated_at=now(), updated_by=actor
  where id=target_id returning * into d;
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'BOARD_DECISION_UPDATED','BoardDecision',d.id::text,jsonb_build_object('decidedOn',d.decided_on,'category',d.category,'outcome',d.outcome,
  'votes',case when d.votes_for is null then null else jsonb_build_object('for',d.votes_for,'against',d.votes_against,'abstain',d.votes_abstain) end,
  'hasMinutes',d.minutes_url<>'','revision',d.revision,'changed',to_jsonb(changed)));
 return rush.board_decision_json(d);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_board_decision"(uuid, integer, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_board_decision"(uuid, integer, jsonb) FROM PUBLIC;
