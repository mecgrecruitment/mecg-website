CREATE OR REPLACE FUNCTION rush.claim_notification (
  target_notification_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return null;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."claim_notification"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."claim_notification"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.claim_notification(text) FROM authenticated;
