CREATE OR REPLACE FUNCTION rush.kernel_input_hash (
  p_input jsonb
)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select encode(sha256(convert_to(coalesce(p_input, 'null'::jsonb)::text, 'UTF8')), 'hex');
$function$;

GRANT EXECUTE ON FUNCTION "rush"."kernel_input_hash"(jsonb) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."kernel_input_hash"(jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.kernel_input_hash(jsonb) FROM authenticated;
