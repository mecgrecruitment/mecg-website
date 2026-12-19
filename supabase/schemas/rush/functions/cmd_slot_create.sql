CREATE OR REPLACE FUNCTION rush.cmd_slot_create (
  p_command_id uuid,
  p_cycle_id   text,
  p_event_id   text,
  p_starts_at  timestamp with time zone,
  p_ends_at    timestamp with time zone,
  p_capacity   integer
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb := rush.kernel_begin(p_command_id, 'slot.create', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_event_id, p_starts_at, p_ends_at, p_capacity)));
  v_cycle text;
  v_id text;
  v_result jsonb;
begin
  if v_replay is not null then return v_replay; end if;
  v_cycle := rush.router_require('RECRUITMENT_OPERATIONS', 'event', p_event_id, p_cycle_id);
  v_id := rush.create_event_slot(p_event_id, p_starts_at, p_ends_at, p_capacity);
  perform rush.kernel_emit(p_command_id, 'slot.create', 'event_slot', coalesce(v_id, ''), 'slot.created',
    jsonb_build_object('eventId', p_event_id, 'capacity', p_capacity), v_cycle);
  v_result := jsonb_build_object('id', v_id);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_slot_create"(uuid, text, text, timestamp WITH time zone, timestamp WITH time zone, integer) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_slot_create"(uuid, text, text, timestamp WITH time zone, timestamp WITH time zone, integer) FROM PUBLIC;
