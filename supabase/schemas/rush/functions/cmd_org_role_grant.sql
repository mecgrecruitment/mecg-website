CREATE OR REPLACE FUNCTION rush.cmd_org_role_grant (
  p_command_id uuid,
  p_person_id  uuid,
  p_role       text,
  p_term_start date DEFAULT NULL::date,
  p_term_end   date DEFAULT NULL::date
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'org_role.grant', rush.kernel_input_hash(jsonb_build_array(p_person_id, p_role, p_term_start, p_term_end)));
  v_actor uuid := rush.actor_id();
  v_start date := coalesce(p_term_start, current_date);
  v_row rush.org_roles%rowtype;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  if not rush.is_current_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('BOARD', 'OFFICER', 'OWNER') then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  if p_person_id is null or not exists (select 1 from rush.profiles p where p.id = p_person_id and p.active) then
    raise exception 'Person not found' using errcode = '22023';
  end if;
  if p_term_end is not null and p_term_end < v_start then
    raise exception 'The term cannot end before it starts' using errcode = '22023';
  end if;

  insert into rush.org_roles (person_id, role, term_start, term_end, granted_by)
  values (p_person_id, p_role, v_start, p_term_end, v_actor)
  on conflict (person_id, role, term_start) do nothing
  returning * into v_row;
  if not found then
    raise exception 'That person already has this role starting that day.' using errcode = 'P0001';
  end if;

  v_result := jsonb_build_object('id', v_row.id, 'personId', v_row.person_id, 'role', v_row.role,
    'termStart', v_row.term_start::text, 'termEnd', v_row.term_end::text);
  perform rush.kernel_emit(p_command_id, 'org_role.grant', 'org_role', v_row.id::text, 'org_role.granted',
    jsonb_build_object('personId', v_row.person_id, 'role', v_row.role,
      'termStart', v_row.term_start::text, 'termEnd', v_row.term_end::text));
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_org_role_grant"(uuid, uuid, text, date, date) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_org_role_grant"(uuid, uuid, text, date, date) FROM PUBLIC;
