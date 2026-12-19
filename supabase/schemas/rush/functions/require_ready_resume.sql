CREATE OR REPLACE FUNCTION rush.require_ready_resume()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  application_owner uuid;
begin
  if new.resume_storage_path is null then return new; end if;
  select p.auth_user_id into application_owner from rush.pnms p where p.id = new.pnm_id;
  if not exists (
    select 1 from rush.application_documents d
    where d.object_path = new.resume_storage_path
      and d.owner_user_id = application_owner
      and d.cycle_id = new.cycle_id
      and d.status in ('READY', 'ATTACHED')
  ) then raise exception 'verified resume required' using errcode = '22023'; end if;

  if tg_op = 'INSERT' or old.resume_storage_path is distinct from new.resume_storage_path then
    update rush.application_documents
    set status = 'SUPERSEDED', superseded_at = now()
    where owner_user_id = application_owner and cycle_id = new.cycle_id
      and kind = 'RESUME' and status = 'ATTACHED'
      and object_path <> new.resume_storage_path;
    update rush.application_documents
    set status = 'ATTACHED', application_id = new.id
    where object_path = new.resume_storage_path and owner_user_id = application_owner;
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."require_ready_resume"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."require_ready_resume"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.require_ready_resume() FROM authenticated;
