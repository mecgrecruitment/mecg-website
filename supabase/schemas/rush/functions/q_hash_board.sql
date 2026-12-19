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

GRANT EXECUTE ON FUNCTION "rush"."q_hash_board"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."q_hash_board"(text) FROM PUBLIC;
