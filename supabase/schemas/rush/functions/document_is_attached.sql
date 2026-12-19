CREATE OR REPLACE FUNCTION rush.document_is_attached (
  p_application_id text,
  p_kind           text,
  p_path           text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select exists (
    select 1 from rush.documents d
    where d.application_id = p_application_id and d.kind = p_kind and d.object_path = p_path
      and d.state = 'ATTACHED'
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."document_is_attached"(text, text, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."document_is_attached"(text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.document_is_attached(text, text, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.document_is_attached(text, text, text) FROM service_role;
