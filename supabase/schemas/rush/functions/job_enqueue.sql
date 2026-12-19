CREATE OR REPLACE FUNCTION rush.job_enqueue (
  p_kind            text,
  p_payload         jsonb                    DEFAULT '{}'::jsonb,
  p_run_at          timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_idempotency_key text                     DEFAULT NULL::text,
  p_max_attempts    integer                  DEFAULT 5,
  p_source_event_id bigint                   DEFAULT NULL::bigint
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_id uuid;
begin
  insert into rush.job (kind, payload, run_at, idempotency_key, max_attempts, source_event_id)
  values (p_kind, coalesce(p_payload, '{}'::jsonb), coalesce(p_run_at, now()), p_idempotency_key, p_max_attempts, p_source_event_id)
  on conflict (idempotency_key) do nothing
  returning id into v_id;
  if v_id is null then
    select j.id into v_id from rush.job j where j.idempotency_key = p_idempotency_key;
  end if;
  return v_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_enqueue"(text, jsonb, timestamp WITH time zone, text, integer, bigint) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_enqueue"(text, jsonb, timestamp WITH time zone, text, integer, bigint) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_enqueue(text, jsonb, timestamp with time zone, text, integer, bigint) FROM authenticated;
