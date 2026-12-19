CREATE OR REPLACE FUNCTION rush.client_closeout_overview()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if not rush.engagement_is_board() then raise exception 'Board access required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(rush.client_feedback_json(f.project_id) order by f.requested_at) from rush.client_feedback f),'[]'::jsonb);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."client_closeout_overview"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."client_closeout_overview"() FROM PUBLIC;
