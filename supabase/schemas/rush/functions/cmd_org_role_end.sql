CREATE OR REPLACE FUNCTION rush.cmd_org_role_end (
  p_command_id  uuid,
  p_org_role_id uuid,
  p_term_end    date DEFAULT NULL::date
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'org_role.end', rush.kernel_input_hash(jsonb_build_array(p_org_role_id, p_term_end)));
  v_old rush.org_roles%rowtype;
  v_end date := coalesce(p_term_end, current_date);
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  if not rush.is_current_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  select * into v_old from rush.org_roles where id = p_org_role_id for update;
  if not found then raise exception 'Role not found' using errcode = 'P0002'; end if;
  if v_end < v_old.term_start then
    raise exception 'The term cannot end before it starts' using errcode = '22023';
  end if;
  if v_old.term_end is not null and v_old.term_end <= v_end then
    raise exception 'That role already ends on or before that day.' using errcode = 'P0001';
  end if;
  -- The last current Owner grant cannot be ended: nobody could grant roles again.
  -- Serialize with other ends so two Owners cannot each end the other's grant.
  if v_old.role = 'OWNER' and v_old.source = 'GRANT' then
    perform pg_advisory_xact_lock(hashtextextended('org-role-owner-guard', 0));
    if not exists (
      select 1 from rush.org_roles o
      where o.id <> v_old.id and o.role = 'OWNER' and o.source = 'GRANT'
        and o.term_start <= v_end + 1
        and (o.term_end is null or o.term_end >= v_end + 1)
        and exists (select 1 from rush.profiles q where q.id = o.person_id and q.active)
    ) then
      raise exception 'This is the last current Owner grant. Grant another Owner first.' using errcode = 'P0001';
    end if;
  end if;
  update rush.org_roles set term_end = v_end where id = p_org_role_id;
  v_result := jsonb_build_object('id', v_old.id, 'personId', v_old.person_id, 'role', v_old.role,
    'termStart', v_old.term_start::text, 'termEnd', v_end::text);
  perform rush.kernel_emit(p_command_id, 'org_role.end', 'org_role', v_old.id::text, 'org_role.ended',
    jsonb_build_object('personId', v_old.person_id, 'role', v_old.role, 'termEnd', v_end::text,
      'previousTermEnd', v_old.term_end::text));
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_org_role_end"(uuid, uuid, date) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_org_role_end"(uuid, uuid, date) FROM PUBLIC;
