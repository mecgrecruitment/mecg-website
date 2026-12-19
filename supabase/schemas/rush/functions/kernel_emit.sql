CREATE OR REPLACE FUNCTION rush.kernel_emit (
  p_command_id     uuid,
  p_command        text,
  p_aggregate_type text,
  p_aggregate_id   text,
  p_event_type     text,
  p_data           jsonb DEFAULT '{}'::jsonb,
  p_cycle_id       text  DEFAULT NULL::text,
  p_request_id     text  DEFAULT NULL::text
)
  RETURNS bigint
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  insert into rush.event_log
    (actor_id, command_id, command, aggregate_type, aggregate_id, cycle_id, event_type, data, request_id)
  values
    (rush.actor_id(), p_command_id, p_command, p_aggregate_type, p_aggregate_id, p_cycle_id, p_event_type,
     coalesce(p_data, '{}'::jsonb), p_request_id)
  returning id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."kernel_emit"(uuid, text, text, text, text, jsonb, text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."kernel_emit"(uuid, text, text, text, text, jsonb, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.kernel_emit(uuid, text, text, text, text, jsonb, text, text) FROM authenticated;
