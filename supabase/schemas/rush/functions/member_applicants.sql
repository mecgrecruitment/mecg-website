CREATE OR REPLACE FUNCTION rush.member_applicants (
  target_cycle_id text
)
  RETURNS TABLE (
    id   text,
    name text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select a.id,p.name from rush.applications a join rush.pnms p on p.id=a.pnm_id
  where a.cycle_id=target_cycle_id
    and rush.has_cycle_role(target_cycle_id,array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
    and not rush.is_active_screening_reviewer(target_cycle_id)
  order by p.name;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."member_applicants"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."member_applicants"(text) FROM PUBLIC;
