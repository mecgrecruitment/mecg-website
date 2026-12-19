CREATE OR REPLACE FUNCTION rush.decision_notification_id (
  target_decision_id text
)
  RETURNS text
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  target_cycle text;
  item rush.notification_outbox%rowtype;
begin
  select cycle_id into target_cycle from rush.decisions where id = target_decision_id;
  if target_cycle is null then return null; end if;
  if rush.actor_id() is null or not rush.has_cycle_role(target_cycle, array['BOARD','PANEL','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into item from rush.notification_outbox where decision_id = target_decision_id and template_key = 'DECISION_RELEASED';
  if item.id is null then return null; end if;
  return item.id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_notification_id"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_notification_id"(text) FROM PUBLIC;
