CREATE OR REPLACE FUNCTION rush.my_budget_requests()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if not rush.budget_is_member() then raise exception 'Active membership required' using errcode='42501'; end if;
 return jsonb_build_object('requests',coalesce((
  select jsonb_agg(rush.budget_request_json(r) order by r.created_at desc, r.id)
  from rush.budget_requests r where r.requester_id=rush.actor_id()),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."my_budget_requests"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_budget_requests"() FROM PUBLIC;
