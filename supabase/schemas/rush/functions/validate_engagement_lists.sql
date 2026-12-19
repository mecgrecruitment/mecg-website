CREATE OR REPLACE FUNCTION rush.validate_engagement_lists (
  milestones jsonb,
  risks      jsonb
)
  RETURNS void
  LANGUAGE plpgsql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
declare item jsonb;
begin
 if jsonb_typeof(milestones) is distinct from 'array' or jsonb_array_length(milestones)>30
  or jsonb_typeof(risks) is distinct from 'array' or jsonb_array_length(risks)>30 then
  raise exception 'Invalid milestones or risks' using errcode='22023'; end if;
 if (select count(distinct value->>'id')<>count(*) from jsonb_array_elements(milestones))
  or (select count(distinct value->>'id')<>count(*) from jsonb_array_elements(risks)) then
  raise exception 'Duplicate milestone or risk' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(milestones) loop
  if jsonb_typeof(item) is distinct from 'object'
   or exists(select 1 from jsonb_object_keys(item) k where k not in ('id','title','due','done'))
   or jsonb_typeof(item->'id') is distinct from 'string' or item->>'id' !~ '^[A-Za-z0-9-]{1,64}$'
   or jsonb_typeof(item->'title') is distinct from 'string' or char_length(trim(item->>'title')) not between 1 and 200 or item->>'title'<>trim(item->>'title')
   or jsonb_typeof(item->'due') is distinct from 'string' or item->>'due'=''
   or jsonb_typeof(item->'done') is distinct from 'string' then
   raise exception 'Check each milestone has a title and due date' using errcode='22023'; end if;
  perform rush.validate_engagement_date(item->>'due');
  perform rush.validate_engagement_date(item->>'done');
 end loop;
 for item in select value from jsonb_array_elements(risks) loop
  if jsonb_typeof(item) is distinct from 'object'
   or exists(select 1 from jsonb_object_keys(item) k where k not in ('id','kind','text','status'))
   or jsonb_typeof(item->'id') is distinct from 'string' or item->>'id' !~ '^[A-Za-z0-9-]{1,64}$'
   or coalesce(item->>'kind','') not in ('RISK','BLOCKER')
   or coalesce(item->>'status','') not in ('OPEN','RESOLVED')
   or jsonb_typeof(item->'text') is distinct from 'string' or char_length(trim(item->>'text')) not between 1 and 1000 or item->>'text'<>trim(item->>'text') then
   raise exception 'Check each risk or blocker' using errcode='22023'; end if;
 end loop;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."validate_engagement_lists"(jsonb, jsonb) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."validate_engagement_lists"(jsonb, jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.validate_engagement_lists(jsonb, jsonb) FROM authenticated;
