CREATE OR REPLACE FUNCTION rush.sync_headshot_document()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if tg_op = 'UPDATE' then
    if old.headshot_storage_path is not distinct from new.headshot_storage_path then
      return new;
    end if;
    update rush.documents set state = 'SUPERSEDED'
    where id = 'headshot:' || old.id || ':' || old.headshot_storage_path and state = 'ATTACHED';
  end if;
  if new.headshot_storage_path is not null then
    insert into rush.documents (id, kind, object_path, cycle_id, application_id, uploader_id, state)
    select 'headshot:' || new.id || ':' || new.headshot_storage_path, 'HEADSHOT',
      new.headshot_storage_path, new.cycle_id, new.id, p.auth_user_id, 'ATTACHED'
    from rush.pnms p where p.id = new.pnm_id
    on conflict (id) do update set state = excluded.state, uploader_id = excluded.uploader_id;
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."sync_headshot_document"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."sync_headshot_document"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.sync_headshot_document() FROM authenticated;

REVOKE ALL ON FUNCTION rush.sync_headshot_document() FROM service_role;
