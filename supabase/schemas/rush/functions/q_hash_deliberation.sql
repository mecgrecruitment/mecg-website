CREATE OR REPLACE FUNCTION rush.q_hash_deliberation (
  p_cycle_id text,
  p_stage    text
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
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  v_panel := rush.authz_has('HASH_PANEL_ACCESS', p_cycle_id);
  v_manage := rush.authz_has('MANAGE_CYCLE', p_cycle_id);
  v_ops := rush.authz_has('RECRUITMENT_OPERATIONS', p_cycle_id);
  if not v_panel and not v_manage then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'panelOnly', v_panel and not v_manage and not v_ops,
    'votedApplicationIds', case when p_stage in ('APPLICATION', 'SPEED_DATING', 'GROUP_CASE')
      then coalesce((select jsonb_agg(distinct v.application_id) from rush.hash_votes v
                     where v.cycle_id = p_cycle_id and v.stage = p_stage), '[]'::jsonb)
      else '[]'::jsonb end);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."q_hash_deliberation"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."q_hash_deliberation"(text, text) FROM PUBLIC;
