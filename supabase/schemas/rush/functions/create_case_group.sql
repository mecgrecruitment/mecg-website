CREATE OR REPLACE FUNCTION rush.create_case_group (
  target_cycle_id text,
  group_name      text,
  group_prompt    text DEFAULT ''::text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare result_id text;
begin
  if not rush.has_cycle_capability(target_cycle_id,'CASE_GROUPS') then raise exception 'forbidden' using errcode='42501'; end if;
  insert into rush.case_groups(cycle_id,name,prompt) values(target_cycle_id,trim(group_name),coalesce(group_prompt,'')) returning id into result_id;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(rush.actor_id(),target_cycle_id,'CASE_GROUP_CREATED','CaseGroup',result_id);
  return result_id;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."create_case_group"(text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."create_case_group"(text, text, text) FROM PUBLIC;
