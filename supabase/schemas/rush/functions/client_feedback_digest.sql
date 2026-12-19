CREATE OR REPLACE FUNCTION rush.client_feedback_digest (
  raw_token text
)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
 select case when raw_token ~ '^[0-9a-f]{64}$' then encode(extensions.digest(raw_token,'sha256'),'hex') end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."client_feedback_digest"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."client_feedback_digest"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.client_feedback_digest(text) FROM authenticated;
