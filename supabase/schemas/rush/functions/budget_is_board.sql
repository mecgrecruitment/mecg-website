CREATE OR REPLACE FUNCTION rush.budget_is_board()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select rush.org_role_has(array['BOARD', 'OWNER']);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."budget_is_board"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."budget_is_board"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.budget_is_board() FROM authenticated;
