CREATE OR REPLACE FUNCTION rush.set_coffee_chat_status (
  request_id     text,
  new_status     text,
  matched_member text DEFAULT NULL::text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_cycle_id text;
begin
  if new_status not in ('NEW', 'MATCHED', 'DONE', 'DECLINED') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  select cycle_id into v_cycle_id from rush.coffee_chat_requests where id = request_id;
  if v_cycle_id is null or v_cycle_id not in (select rush.actor_cycles_with_role(array['BOARD'::rush.member_role, 'OWNER'::rush.member_role])) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update rush.coffee_chat_requests
  set status = new_status,
      matched_with = case when new_status = 'NEW' then null else coalesce(nullif(trim(matched_member), ''), matched_with) end,
      updated_at = now()
  where id = request_id;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values ((select rush.actor_id()), v_cycle_id, 'COFFEE_CHAT_STATUS_SET', 'CoffeeChatRequest', request_id, jsonb_build_object('status', new_status));
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_coffee_chat_status"(text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_coffee_chat_status"(text, text, text) FROM PUBLIC;
