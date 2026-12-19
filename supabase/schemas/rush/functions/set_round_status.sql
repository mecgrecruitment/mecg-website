CREATE OR REPLACE FUNCTION rush.set_round_status (
  target_round_id text,
  next_status     rush.round_status
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  current_row rush.rounds%rowtype;
begin
  select * into current_row from rush.rounds where id = target_round_id for update;
  if current_row.id is null or not rush.has_cycle_role(current_row.cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform rush.transition_round(gen_random_uuid(), target_round_id, next_status::text, current_row.status::text, null);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_round_status"(text, rush.round_status) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_round_status"(text, rush.round_status) FROM PUBLIC;
