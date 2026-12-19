-- Preserve authorized workflow reads while withholding drafts and free text from blind reviewers.

drop policy applications_read_internal on rush.applications;
CREATE POLICY "applications_read_internal" ON "rush"."applications"
  FOR SELECT
  TO "authenticated"
  USING
    (((NOT COALESCE((id IN ( SELECT rush.actor_conflicted_application_ids() AS actor_conflicted_application_ids)), false)) AND ((cycle_id IN ( SELECT
    rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)) OR
    (status <> 'DRAFT'::rush.application_status AND cycle_id IN (SELECT rush.actor_cycles_with_role(ARRAY['PANEL'::rush.member_role]))) OR
    ((cycle_id IN ( SELECT rush.actor_cycles_with_capability('CANDIDATE_ACCESS'::text) AS actor_cycles_with_capability)) AND (NOT COALESCE((cycle_id IN ( SELECT
    rush.actor_active_screening_reviewer_cycles() AS actor_active_screening_reviewer_cycles)),
    false))) OR
    ((id IN ( SELECT rush.actor_assigned_application_ids() AS actor_assigned_application_ids)) AND (NOT COALESCE((cycle_id IN ( SELECT rush.actor_active_screening_reviewer_cycles()
    AS actor_active_screening_reviewer_cycles)), false))))));

drop policy checkins_read_cycle_staff on rush.checkins;
CREATE POLICY "checkins_read_cycle_staff" ON "rush"."checkins"
  FOR SELECT
  TO "authenticated"
  USING
    ((rush.event_cycle_id(event_id) IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role,
    'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role)));

drop policy event_impressions_read_own_or_staff on rush.event_impressions;
CREATE POLICY "event_impressions_read_own_or_staff" ON "rush"."event_impressions"
  FOR SELECT
  TO "authenticated"
  USING
    (((member_id = ( SELECT rush.actor_id() AS actor_id)) OR (rush.event_cycle_id(event_id) IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role,
    'OWNER'::rush.member_role, 'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role))));

CREATE OR REPLACE VIEW "rush"."evaluations" WITH (security_barrier=true) AS  SELECT source_id AS id,
    assignment_id,
    reviewer_id AS evaluator_id,
    rubric_id,
    version,
    status,
    CASE WHEN pg_has_role(current_user, 'service_role', 'USAGE') OR reviewer_id = (SELECT rush.actor_id()) OR EXISTS (
      SELECT 1 FROM rush.evaluation_assignments assignment JOIN rush.rounds round ON round.id = assignment.round_id
      WHERE assignment.id = assessments.assignment_id AND rush.has_cycle_capability(round.cycle_id, 'CANDIDATE_ACCESS')
    ) THEN evidence END AS evidence,
    submitted_at,
    supersedes_id,
    voided_at,
    created_at,
    updated_at,
    session
   FROM rush.assessments
  WHERE ((source = 'evaluation'::text) AND rush.can_read_compatibility_evaluation(assignment_id, reviewer_id, status));

CREATE OR REPLACE VIEW "rush"."criterion_ratings" WITH (security_barrier=true) AS  SELECT r.id,
    a.source_id AS evaluation_id,
    r."criterionId" AS criterion_id,
    r.score,
    CASE WHEN pg_has_role(current_user, 'service_role', 'USAGE') OR a.reviewer_id = (SELECT rush.actor_id()) OR EXISTS (
      SELECT 1 FROM rush.evaluation_assignments assignment JOIN rush.rounds round ON round.id = assignment.round_id
      WHERE assignment.id = a.assignment_id AND rush.has_cycle_capability(round.cycle_id, 'CANDIDATE_ACCESS')
    ) THEN r.note END AS note
   FROM (rush.assessments a
     CROSS JOIN LATERAL jsonb_to_recordset(a.ratings) r(id text, "criterionId" text, score integer, note text))
  WHERE ((a.source = 'evaluation'::text) AND rush.can_read_compatibility_interview_ratings(a.assignment_id, a.reviewer_id, a.status));

CREATE OR REPLACE FUNCTION rush.q_hash_board (
  p_cycle_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_panel boolean;
  v_manage boolean;
  v_ops boolean;
  v_panel_only boolean;
  v_final boolean;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  v_panel := rush.authz_has('HASH_PANEL_ACCESS', p_cycle_id);
  v_manage := rush.authz_has('MANAGE_CYCLE', p_cycle_id);
  v_ops := rush.authz_has('RECRUITMENT_OPERATIONS', p_cycle_id);
  if not v_panel and not v_manage then raise exception 'forbidden' using errcode = '42501'; end if;
  v_panel_only := v_panel and not v_manage and not v_ops;
  v_final := exists (select 1 from rush.rush_cycles c where c.id = p_cycle_id and c.status = 'DECISION_LOCK');
  return jsonb_build_object(
    'panelOnly', v_panel_only,
    'activeMembersByRole', coalesce((select jsonb_object_agg(r.role, r.n)
        from (select m.role::text as role, count(*) as n from rush.memberships m
              where m.cycle_id = p_cycle_id and m.active group by m.role) r), '{}'::jsonb),
    'impressionCounts', case when v_panel_only then coalesce((
      select jsonb_object_agg(summary.application_id, summary.count)
      from (
        select impression.application_id, count(*)
        from rush.event_impressions impression
        join rush.events event on event.id = impression.event_id and event.cycle_id = p_cycle_id
        join rush.applications application on application.id = impression.application_id and application.cycle_id = p_cycle_id
        where application.status <> 'DRAFT' and not rush.actor_has_application_conflict(application.id)
        group by impression.application_id
      ) summary
    ), '{}'::jsonb) else '{}'::jsonb end,
    'readiness', case when v_panel and v_final then rush.hash_decision_readiness(p_cycle_id) else '{}'::jsonb end,
    'recusalCounts', case when v_panel_only then '{}'::jsonb else coalesce((select jsonb_object_agg(s.application_id, s.n)
        from (select c.application_id, count(*) as n from rush.conflict_declarations c
              join rush.applications a on a.id = c.application_id
              where a.cycle_id = p_cycle_id group by c.application_id) s), '{}'::jsonb) end);
end;
$function$;
