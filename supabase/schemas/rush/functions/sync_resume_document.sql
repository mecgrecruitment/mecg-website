CREATE OR REPLACE FUNCTION rush.sync_resume_document()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if tg_op = 'DELETE' then
    delete from rush.documents where id = 'resume:' || old.id;
    return old;
  end if;
  insert into rush.documents (id, kind, object_path, cycle_id, application_id, uploader_id, state)
  values ('resume:' || new.id, 'RESUME', new.object_path, new.cycle_id, new.application_id,
    new.owner_user_id, rush.resume_catalog_state(new.status))
  on conflict (id) do update set object_path = excluded.object_path, cycle_id = excluded.cycle_id,
    application_id = excluded.application_id, uploader_id = excluded.uploader_id, state = excluded.state;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."sync_resume_document"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."sync_resume_document"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.sync_resume_document() FROM authenticated;

REVOKE ALL ON FUNCTION rush.sync_resume_document() FROM service_role;
