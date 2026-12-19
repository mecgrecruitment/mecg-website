CREATE OR REPLACE FUNCTION rush.rotate_event_token (
  target_event_id text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare raw_token text:=gen_random_uuid()::text||gen_random_uuid()::text; target_cycle text;
begin
  select cycle_id into target_cycle from rush.events where id=target_event_id for update;
  if target_cycle is null or not rush.has_cycle_capability(target_cycle,'EVENTS') then raise exception 'forbidden' using errcode='42501'; end if;
  update rush.events set checkin_token_digest=encode(extensions.digest(raw_token,'sha256'),'hex') where id=target_event_id;
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(rush.actor_id(),target_cycle,'CHECKIN_TOKEN_ROTATED','Event',target_event_id);
  return raw_token;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."rotate_event_token"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."rotate_event_token"(text) FROM PUBLIC;
