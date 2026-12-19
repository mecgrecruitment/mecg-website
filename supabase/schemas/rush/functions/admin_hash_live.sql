CREATE OR REPLACE FUNCTION rush.admin_hash_live (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select jsonb_build_object(
    'stage', rush.current_hash_stage(target_cycle_id),
    'presentingId', (select coalesce(p.application_id, c.hash_presenting_application_id)
                     from rush.rush_cycles c left join rush.hash_pending_presenters p on p.cycle_id = c.id
                     where c.id = target_cycle_id),
    'tally', (select coalesce(jsonb_agg(to_jsonb(t) order by t.application_id), '[]'::jsonb)
              from rush.hash_tally(target_cycle_id) t)
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."admin_hash_live"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."admin_hash_live"(text) FROM PUBLIC;
