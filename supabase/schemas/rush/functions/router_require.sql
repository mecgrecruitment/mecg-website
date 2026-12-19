CREATE OR REPLACE FUNCTION rush.router_require (
  p_capability     text,
  p_kind           text,
  p_id             text,
  p_client_cycle   text,
  p_alt_capability text DEFAULT NULL::text
)
  RETURNS text
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_cycle text := rush.router_cycle_of(p_kind, p_id);
begin
  if v_cycle is null
     or not (rush.authz_has(p_capability, v_cycle) or (p_alt_capability is not null and rush.authz_has(p_alt_capability, v_cycle)))
     or p_client_cycle is distinct from v_cycle then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v_cycle;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."router_require"(text, text, text, text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."router_require"(text, text, text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.router_require(text, text, text, text, text) FROM authenticated;
