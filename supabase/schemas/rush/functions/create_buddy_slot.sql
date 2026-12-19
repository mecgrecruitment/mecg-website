CREATE OR REPLACE FUNCTION rush.create_buddy_slot (
  target_cycle_id text,
  slot_starts_at  timestamp with time zone,
  slot_ends_at    timestamp with time zone
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare result_id text;
begin
  if rush.actor_id() is null or not rush.has_cycle_role(target_cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[]) then raise exception 'forbidden' using errcode='42501'; end if;
  insert into rush.buddy_slots (cycle_id, member_id, starts_at, ends_at) values (target_cycle_id, rush.actor_id(), slot_starts_at, slot_ends_at) returning id into result_id;
  return result_id;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."create_buddy_slot"(text, timestamp WITH time zone, timestamp WITH time zone) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."create_buddy_slot"(text, timestamp WITH time zone, timestamp WITH time zone) FROM PUBLIC;
