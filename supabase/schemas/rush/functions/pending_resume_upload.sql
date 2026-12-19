CREATE OR REPLACE FUNCTION rush.pending_resume_upload (
  target_document_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object(
    'documentId', d.id,
    'path', d.object_path,
    'declaredSize', d.declared_size,
    'filename', d.original_filename
  )
  from rush.application_documents d
  where d.id = target_document_id
    and d.owner_user_id = rush.actor_id()
    and d.status = 'PENDING'
    and d.created_at >= now() - interval '1 hour';
$function$;

GRANT EXECUTE ON FUNCTION "rush"."pending_resume_upload"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."pending_resume_upload"(text) FROM PUBLIC;
