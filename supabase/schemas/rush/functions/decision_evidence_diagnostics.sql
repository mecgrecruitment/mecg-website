CREATE OR REPLACE FUNCTION rush.decision_evidence_diagnostics (
  target_application_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare application_row rush.applications%rowtype; round_items jsonb; blockers jsonb := '[]'::jsonb;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into application_row from rush.applications where id = target_application_id;
  if application_row.id is null or not rush.has_cycle_role(application_row.cycle_id, array['PANEL','OWNER']::rush.member_role[])
    then raise exception 'application unavailable' using errcode = '42501'; end if;
  if exists (select 1 from rush.conflict_declarations conflict where conflict.application_id = target_application_id
    and conflict.declarer_id = rush.actor_id()) then raise exception 'conflict declared' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'roundId', r.round_id, 'roundName', r.round_name, 'kind', r.kind, 'status', r.status,
    'validLockedEvaluations', r.valid_locked_evaluations, 'requiredEvaluations', requirement.review_count,
    'missingRequiredCriteria', to_jsonb(r.missing_required_criteria),
    'blockers', (case when r.status not in ('FROZEN','FINALIZED') then '["ROUND_NOT_CLOSED"]'::jsonb else '[]'::jsonb end)
      || (case when r.valid_locked_evaluations < requirement.review_count then '["VALID_LOCKED_EVALUATIONS_MISSING"]'::jsonb else '[]'::jsonb end)
  ) order by r.round_name, r.round_id), '[]'::jsonb) into round_items
  from rush.decision_evidence_rounds(target_application_id) r
  cross join lateral (select rush.round_evaluation_requirement(r.round_id, target_application_id) as review_count) requirement;
  if jsonb_array_length(round_items) = 0 then blockers := blockers || '["NO_REQUIRED_ROUNDS"]'::jsonb; end if;
  if application_row.status in ('DRAFT','WITHDRAWN') then blockers := blockers || '["APPLICATION_INELIGIBLE"]'::jsonb; end if;
  return jsonb_build_object('applicationId', application_row.id, 'applicationStatus', application_row.status,
    'ready', rush.is_decision_ready(target_application_id), 'blockers', blockers, 'rounds', round_items);
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_evidence_diagnostics"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_evidence_diagnostics"(text) FROM PUBLIC;
