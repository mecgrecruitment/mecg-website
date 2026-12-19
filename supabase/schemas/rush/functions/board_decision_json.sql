CREATE OR REPLACE FUNCTION rush.board_decision_json (
  d rush.board_decisions
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  'id',d.id,'decidedOn',d.decided_on::text,'title',d.title,'category',d.category,'outcome',d.outcome,'summary',d.summary,
  'votes',case when d.votes_for is null then null else jsonb_build_object('for',d.votes_for,'against',d.votes_against,'abstain',d.votes_abstain) end,
  'minutesUrl',d.minutes_url,'revision',d.revision,'createdAt',d.created_at,'updatedAt',d.updated_at,
  'createdByName',(select p.display_name from rush.profiles p where p.id=d.created_by),
  'updatedByName',(select p.display_name from rush.profiles p where p.id=d.updated_by));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."board_decision_json"(rush.board_decisions) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."board_decision_json"(rush.board_decisions) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.board_decision_json(rush.board_decisions) FROM authenticated;
