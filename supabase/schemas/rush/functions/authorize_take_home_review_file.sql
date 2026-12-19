CREATE OR REPLACE FUNCTION rush.authorize_take_home_review_file (
  target_assignment_id text,
  target_document_id   text
)
  RETURNS TABLE (
    object_path text,
    file_name   text
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  authorized rush.documents%rowtype;
begin
  if target_document_id is null then
    raise exception 'submission file not found' using errcode = 'P0002';
  end if;
  select * into authorized from rush.take_home_review_files(target_assignment_id, target_document_id);
  if not found then
    raise exception 'submission file not found' using errcode = 'P0002';
  end if;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), authorized.cycle_id, 'TAKE_HOME_FILE_VIEWED', 'Document', authorized.id,
    jsonb_build_object('assignmentId', target_assignment_id));
  return query select authorized.object_path, authorized.file_name;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."authorize_take_home_review_file"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."authorize_take_home_review_file"(text, text) FROM PUBLIC;
