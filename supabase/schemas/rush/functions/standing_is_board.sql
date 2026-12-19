CREATE OR REPLACE FUNCTION rush.standing_is_board (
  target_cycle_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select exists(select 1 from rush.memberships m join rush.profiles p on p.id=m.user_id
  where m.user_id=rush.actor_id() and m.cycle_id=target_cycle_id and m.active and p.active and m.role in ('BOARD','OWNER'));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."standing_is_board"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."standing_is_board"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.standing_is_board(text) FROM authenticated;
