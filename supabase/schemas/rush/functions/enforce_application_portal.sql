CREATE OR REPLACE FUNCTION rush.enforce_application_portal()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  -- service_role is the workflow self-test and admin tooling, not an applicant.
  if auth.role() = 'service_role' then return new; end if;

  -- Only applicant-driven writes are gated. Board operations that advance an
  -- application's status or attach decisions must keep working while closed.
  if tg_op = 'INSERT'
     or (new.status = 'SUBMITTED' and old.status is distinct from 'SUBMITTED')
     or new.draft_payload is distinct from old.draft_payload then
    if not rush.application_portal_allows(rush.actor_id()) then
      raise exception 'applications are not open' using errcode = '55000';
    end if;
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."enforce_application_portal"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."enforce_application_portal"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.enforce_application_portal() FROM authenticated;
