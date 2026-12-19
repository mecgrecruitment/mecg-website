CREATE OR REPLACE FUNCTION rush.prepare_headshot_removal (
  target_path text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  update rush.documents d
  set state = case when d.state = 'UPLOADING' then 'REJECTED' else d.state end
  where d.kind = 'HEADSHOT' and d.object_path = target_path
    and d.state in ('UPLOADING', 'REJECTED', 'SUPERSEDED')
    and not exists (select 1 from rush.applications a where a.headshot_storage_path = target_path);
  return found;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."prepare_headshot_removal"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."prepare_headshot_removal"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.prepare_headshot_removal(text) FROM authenticated;
