CREATE OR REPLACE FUNCTION rush.assign_case_group (
  target_group_id       text,
  target_application_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_cycle text;
begin
  select cycle_id into v_cycle from rush.case_groups where id=target_group_id;
  if v_cycle is null or not rush.has_cycle_capability(v_cycle,'CASE_GROUPS') then raise exception 'forbidden' using errcode='42501'; end if;
  if not exists(select 1 from rush.applications where id=target_application_id and cycle_id=v_cycle) then raise exception 'application cycle mismatch' using errcode='22023'; end if;
  delete from rush.case_group_members where application_id=target_application_id and group_id in(select id from rush.case_groups where cycle_id=v_cycle);
  insert into rush.case_group_members(group_id,application_id) values(target_group_id,target_application_id);
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata) values(rush.actor_id(),v_cycle,'CASE_GROUP_ASSIGNED','CaseGroup',target_group_id,jsonb_build_object('applicationId',target_application_id));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."assign_case_group"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."assign_case_group"(text, text) FROM PUBLIC;
