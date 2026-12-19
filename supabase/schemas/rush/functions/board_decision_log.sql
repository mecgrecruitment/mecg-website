CREATE OR REPLACE FUNCTION rush.board_decision_log()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if not rush.decision_log_is_board() then raise exception 'Board access required' using errcode='42501'; end if;
 return jsonb_build_object('decisions',coalesce((
  select jsonb_agg(rush.board_decision_json(d) order by d.decided_on desc, d.created_at desc, d.id)
  from rush.board_decisions d),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."board_decision_log"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."board_decision_log"() FROM PUBLIC;
