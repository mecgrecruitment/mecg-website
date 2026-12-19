CREATE OR REPLACE FUNCTION rush.unassign_case_group (
  target_group_id       text,
  target_application_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  target_cycle text;
begin
  select cycle_id into target_cycle from rush.case_groups where id = target_group_id;
  if target_cycle is null then raise exception 'group missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_capability(target_cycle, 'APPLICANT_OPERATIONS') then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from rush.case_group_members where group_id = target_group_id and application_id = target_application_id;
  if not found then raise exception 'group assignment missing' using errcode = 'P0002'; end if;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), target_cycle, 'CASE_GROUP_UNASSIGNED', 'CaseGroup', target_group_id, jsonb_build_object('applicationId', target_application_id));
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."unassign_case_group"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."unassign_case_group"(text, text) FROM PUBLIC;
