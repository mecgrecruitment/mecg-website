CREATE OR REPLACE FUNCTION rush.resume_catalog_state (
  p_legacy_state text
)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  STRICT
  SET search_path TO ''
  AS $function$
  select case p_legacy_state when 'PENDING' then 'UPLOADING' when 'READY' then 'VALIDATED'
    when 'DELETED' then 'PURGED' else p_legacy_state end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."resume_catalog_state"(text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."resume_catalog_state"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.resume_catalog_state(text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.resume_catalog_state(text) FROM service_role;
