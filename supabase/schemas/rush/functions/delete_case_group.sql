CREATE OR REPLACE FUNCTION rush.delete_case_group (
  target_group_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  target_cycle text;
begin
  select cycle_id into target_cycle from rush.case_groups where id = target_group_id for update;
  if target_cycle is null then raise exception 'group missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_capability(target_cycle, 'APPLICANT_OPERATIONS') then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from rush.case_group_members where group_id = target_group_id) then raise exception 'group is not empty' using errcode = '55000'; end if;
  delete from rush.case_groups where id = target_group_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (rush.actor_id(), target_cycle, 'CASE_GROUP_DELETED', 'CaseGroup', target_group_id);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."delete_case_group"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."delete_case_group"(text) FROM PUBLIC;
