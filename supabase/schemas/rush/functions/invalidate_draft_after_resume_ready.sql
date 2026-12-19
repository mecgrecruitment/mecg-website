CREATE OR REPLACE FUNCTION rush.invalidate_draft_after_resume_ready()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if new.kind = 'RESUME' and new.status = 'READY' then
    if tg_op = 'INSERT' or old.status is distinct from new.status then
      update rush.applications a set draft_revision = gen_random_uuid(),
        draft_mutation_id = null, draft_mutation_expected = null, draft_mutation_payload = null
      where a.id = new.application_id and a.status in ('DRAFT', 'NEEDS_INFO');
    end if;
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."invalidate_draft_after_resume_ready"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."invalidate_draft_after_resume_ready"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.invalidate_draft_after_resume_ready() FROM authenticated;

REVOKE ALL ON FUNCTION rush.invalidate_draft_after_resume_ready() FROM service_role;
