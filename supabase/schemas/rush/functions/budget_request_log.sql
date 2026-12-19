CREATE OR REPLACE FUNCTION rush.budget_request_log()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if not rush.budget_is_board() then raise exception 'Board access required' using errcode='42501'; end if;
 return jsonb_build_object('requests',coalesce((
  select jsonb_agg(rush.budget_request_json(r) order by r.created_at desc, r.id)
  from rush.budget_requests r),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."budget_request_log"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."budget_request_log"() FROM PUBLIC;
