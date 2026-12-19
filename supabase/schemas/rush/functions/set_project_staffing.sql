CREATE OR REPLACE FUNCTION rush.set_project_staffing (
  target_project_id text,
  members           jsonb
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  entry jsonb;
  written integer := 0;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not exists (
    select 1 from rush.memberships m join rush.profiles p on p.id = m.user_id
    where m.user_id = actor and m.active and p.active and m.role in ('BOARD','OWNER')
  ) then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from rush.projects where id = target_project_id) then
    raise exception 'project missing' using errcode = 'P0002';
  end if;
  if jsonb_typeof(members) <> 'array' or jsonb_array_length(members) > 40 then
    raise exception 'invalid staffing' using errcode = '22023';
  end if;

  delete from rush.project_members where project_id = target_project_id;
  for entry in select value from jsonb_array_elements(members) loop
    -- Silently skipping an unknown user id would produce a roster that looks
    -- saved but is not, so an unknown member is an error.
    if not exists (select 1 from rush.profiles p where p.id = (entry->>'userId')::uuid) then
      raise exception 'unknown member' using errcode = 'P0002';
    end if;
    insert into rush.project_members (project_id, user_id, role_label)
    values (target_project_id, (entry->>'userId')::uuid, coalesce(entry->>'roleLabel', ''));
    written := written + 1;
  end loop;

  insert into rush.audit_events (actor_id, action, resource, resource_id, metadata)
  values (actor, 'PROJECT_STAFFING_SET', 'Project', target_project_id, jsonb_build_object('count', written));
  return written;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_project_staffing"(text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_project_staffing"(text, jsonb) FROM PUBLIC;
