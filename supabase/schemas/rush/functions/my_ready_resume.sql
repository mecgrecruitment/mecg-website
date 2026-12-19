CREATE OR REPLACE FUNCTION rush.my_ready_resume (
  target_path text DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object(
    'documentId', d.id, 'path', d.object_path, 'filename', d.original_filename,
    'size', d.verified_size, 'pageCount', d.page_count, 'readyAt', d.ready_at
  )
  from rush.application_documents d
  where d.owner_user_id = rush.actor_id()
    and d.status in ('READY', 'ATTACHED')
    and (target_path is null or d.object_path = target_path)
    and exists (select 1 from rush.resolve_document_read('APPLICANT_PREVIEW', d.object_path))
  order by d.ready_at desc
  limit 1;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_ready_resume"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_ready_resume"(text) FROM PUBLIC;
