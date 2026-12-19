CREATE OR REPLACE FUNCTION rush.bump_application_draft_revision()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  if new.draft_payload is distinct from old.draft_payload or new.status is distinct from old.status then
    new.draft_revision := gen_random_uuid();
    new.draft_mutation_id := null;
    new.draft_mutation_expected := null;
    new.draft_mutation_payload := null;
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."bump_application_draft_revision"() TO PUBLIC, "authenticated", "postgres", "service_role";
