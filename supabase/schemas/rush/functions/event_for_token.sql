CREATE OR REPLACE FUNCTION rush.event_for_token (
  raw_token text
)
  RETURNS TABLE (
    id        text,
    name      text,
    starts_at timestamp with time zone,
    is_open   boolean
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select e.id, e.name, e.starts_at,
    e.status = 'PUBLISHED' and now() between e.checkin_opens_at and e.checkin_closes_at
      and (c.id is null or c.status not in ('CLOSED', 'ARCHIVED'))
  from rush.events e left join rush.rush_cycles c on c.id = e.cycle_id
  where e.checkin_token_digest = encode(extensions.digest(raw_token, 'sha256'), 'hex');
$function$;

GRANT EXECUTE ON FUNCTION "rush"."event_for_token"(text) TO "anon", "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."event_for_token"(text) FROM PUBLIC;
