CREATE OR REPLACE FUNCTION rush.decision_blocker_message (
  p_code text
)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select case p_code
    when 'ACTOR_CONFLICT' then 'You are recused. Ask another unconflicted panel member to review and release this outcome.'
    when 'APPLICATION_WITHDRAWN' then 'The applicant withdrew. Keep the outcome unreleased; review the dossier with the recruitment lead.'
    when 'EVIDENCE_NOT_READY' then 'Every weighted round needs two locked evaluations and a frozen round before this outcome can move.'
    when 'APPROVALS_REQUIRED' then 'Two active, unconflicted panel approvals are required before release.'
    when 'DECISION_NOT_LOCKED' then 'The outcome is not locked. Review the current recommendation and approvals.'
    when 'DECISION_MISSING' then 'The decision is unavailable. Refresh the board and review the applicant dossier.'
    when 'RELEASE_FORBIDDEN' then 'Your release permission changed. Ask the recruitment owner to check access before retrying.'
    when 'RELEASE_FAILED' then 'This outcome was not released. Ask the recruitment owner to investigate, then review and retry.'
    when 'CYCLE_NOT_IN_DECISION_LOCK' then 'Outcomes can only be recorded and approved while the cycle is in decision lock.'
    when 'DECISION_CLOSED' then 'This recommendation is already locked, released or replaced, so it cannot take another approval.'
    when 'ALREADY_APPROVED' then 'You already approved this recommendation.'
    when 'PROPOSER_CANNOT_APPROVE' then 'You recorded this outcome, which counts as your approval. One other panel member has to approve it.'
    when 'NO_OFFER' then 'There is no released offer for this application.'
    when 'OFFER_EXPIRED' then 'This offer has expired. Contact the club if you still want to respond.'
    when 'OFFER_ALREADY_ANSWERED' then 'This offer has already been answered.'
    else 'That change is not allowed right now.'
  end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_blocker_message"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_blocker_message"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_blocker_message(text) FROM authenticated;
