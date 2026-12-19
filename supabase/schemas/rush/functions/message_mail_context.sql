CREATE OR REPLACE FUNCTION rush.message_mail_context (
  p_application_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select jsonb_build_object('name', p.name, 'contact', p.contact, 'cycleId', a.cycle_id)
  from rush.applications a join rush.pnms p on p.id = a.pnm_id
  where a.id = p_application_id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."message_mail_context"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."message_mail_context"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.message_mail_context(text) FROM authenticated;
