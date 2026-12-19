CREATE OR REPLACE FUNCTION rush.router_same_cycle (
  p_kind  text,
  p_id    text,
  p_cycle text
)
  RETURNS void
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if rush.router_cycle_of(p_kind, p_id) is distinct from p_cycle then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."router_same_cycle"(text, text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."router_same_cycle"(text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.router_same_cycle(text, text, text) FROM authenticated;
