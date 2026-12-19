CREATE OR REPLACE FUNCTION rush.kernel_begin (
  p_command_id uuid,
  p_command    text,
  p_input_hash text DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_actor uuid := rush.actor_id();
  v_inserted integer;
  v_existing record;
begin
  if v_actor is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_command_id is null or p_command is null or char_length(p_command) not between 1 and 120 then
    raise exception 'command id and name are required' using errcode = '22023';
  end if;

  insert into rush.command_receipts (actor_id, command_id, command, input_hash)
  values (v_actor, p_command_id, p_command, p_input_hash)
  on conflict (actor_id, command_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    return null;
  end if;

  select r.command, r.result, r.input_hash into v_existing
  from rush.command_receipts r
  where r.actor_id = v_actor and r.command_id = p_command_id;
  if v_existing.command <> p_command then
    raise exception 'command id already used for a different command' using errcode = '22023';
  end if;
  if v_existing.input_hash is not null and p_input_hash is not null and v_existing.input_hash <> p_input_hash then
    raise exception 'idempotency key reused with a different request' using errcode = '22023';
  end if;
  return v_existing.result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."kernel_begin"(uuid, text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."kernel_begin"(uuid, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.kernel_begin(uuid, text, text) FROM authenticated;
