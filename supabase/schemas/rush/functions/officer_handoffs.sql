CREATE OR REPLACE FUNCTION rush.officer_handoffs()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if not rush.officer_handoff_is_board() then raise exception 'Board access required' using errcode='42501'; end if;
 return jsonb_build_object(
  -- Open handoffs first, soonest due first; then finished ones, newest first.
  'handoffs',coalesce((select jsonb_agg(rush.officer_handoff_json(h)
    order by (h.status='OPEN') desc, case when h.status='OPEN' then h.due_on end asc nulls last, h.created_at desc, h.id)
   from rush.officer_handoffs h),'[]'::jsonb),
  'people',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name) order by p.display_name, p.id)
   from rush.profiles p where rush.officer_handoff_eligible(p.id)),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."officer_handoffs"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."officer_handoffs"() FROM PUBLIC;
