CREATE OR REPLACE FUNCTION rush.confirm_headshot_removal (
  target_path text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'candidate-photos' and o.name = target_path)
     or exists (select 1 from rush.applications a where a.headshot_storage_path = target_path) then
    return false;
  end if;
  update rush.documents d set state = 'PURGED'
  where d.kind = 'HEADSHOT' and d.object_path = target_path and d.state in ('REJECTED', 'SUPERSEDED');
  return found or exists (
    select 1 from rush.documents d where d.kind = 'HEADSHOT' and d.object_path = target_path and d.state = 'PURGED'
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."confirm_headshot_removal"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."confirm_headshot_removal"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.confirm_headshot_removal(text) FROM authenticated;
