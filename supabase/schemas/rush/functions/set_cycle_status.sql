CREATE OR REPLACE FUNCTION rush.set_cycle_status (
  target_cycle_id text,
  next_status     rush.cycle_status
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  current_status rush.cycle_status;
begin
  if not rush.has_cycle_role(target_cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select status into current_status from rush.rush_cycles where id = target_cycle_id for update;
  if current_status is null then
    raise exception 'cycle missing' using errcode = 'P0002';
  end if;
  perform rush.transition_cycle(gen_random_uuid(), target_cycle_id, next_status::text, current_status::text, null);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_cycle_status"(text, rush.cycle_status) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_cycle_status"(text, rush.cycle_status) FROM PUBLIC;
