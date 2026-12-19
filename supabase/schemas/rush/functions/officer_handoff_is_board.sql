CREATE OR REPLACE FUNCTION rush.officer_handoff_is_board()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select exists(select 1 from rush.memberships m join rush.profiles p on p.id=m.user_id
  where m.user_id=rush.actor_id() and m.active and p.active and m.role in ('BOARD','OWNER'));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."officer_handoff_is_board"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."officer_handoff_is_board"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.officer_handoff_is_board() FROM authenticated;
