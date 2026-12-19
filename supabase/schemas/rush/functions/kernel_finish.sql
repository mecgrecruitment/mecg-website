CREATE OR REPLACE FUNCTION rush.kernel_finish (
  p_command_id uuid,
  p_result     jsonb
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_actor uuid := rush.actor_id();
begin
  if v_actor is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  update rush.command_receipts
  set result = coalesce(p_result, '{}'::jsonb)
  where actor_id = v_actor and command_id = p_command_id;
  if not found then
    raise exception 'command was not started' using errcode = '55000';
  end if;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."kernel_finish"(uuid, jsonb) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."kernel_finish"(uuid, jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.kernel_finish(uuid, jsonb) FROM authenticated;
