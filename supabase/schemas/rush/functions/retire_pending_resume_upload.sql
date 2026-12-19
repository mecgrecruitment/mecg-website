CREATE OR REPLACE FUNCTION rush.retire_pending_resume_upload (
  document_id text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare removed integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  delete from rush.application_documents where id = document_id and status = 'PENDING';
  get diagnostics removed = row_count;
  return removed > 0;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."retire_pending_resume_upload"(text) TO "postgres", "service_role";

COMMENT ON FUNCTION "rush"."retire_pending_resume_upload"(text) IS 'Drops a PENDING document row once its storage object has been removed. Call only after a successful Storage API delete.';

REVOKE ALL ON FUNCTION "rush"."retire_pending_resume_upload"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.retire_pending_resume_upload(text) FROM authenticated;
