CREATE OR REPLACE FUNCTION rush.cmd_send_board_message (
  p_command_id uuid,
  p_cycle_id   text,
  p_statuses   text[],
  p_subject    text,
  p_body       text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb;
  v_subject text := trim(coalesce(p_subject, ''));
  v_body text := trim(coalesce(p_body, ''));
  v_count integer := 0;
  v_ids text[];
  v_id text;
  v_event bigint;
  v_result jsonb;
begin
  v_replay := rush.kernel_begin(p_command_id, 'board.message.send', rush.kernel_input_hash(jsonb_build_array(p_cycle_id, p_statuses, p_subject, p_body)));
  if v_replay is not null then return v_replay; end if;
  if p_cycle_id is null or not rush.authz_has('RECRUITMENT_OPERATIONS', p_cycle_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(array_length(p_statuses, 1), 0) = 0 then
    raise exception 'pick at least one pipeline status' using errcode = '22023';
  end if;
  -- The same allowlist as the route (PIPELINE_STATUSES in src/lib/workflow.ts): every
  -- application status except DRAFT. A draft was never submitted and must not be mailed.
  if exists (
    select 1 from unnest(p_statuses) s
    where s is null or s not in ('SUBMITTED', 'NEEDS_INFO', 'ELIGIBLE', 'INVITED', 'GROUP_CASE', 'IN_PROCESS',
                                 'FINAL_REVIEW', 'OFFERED', 'WAITLISTED', 'REJECTED', 'WITHDRAWN')
  ) then
    raise exception 'unknown pipeline status' using errcode = '22023';
  end if;
  if v_subject = '' or char_length(v_subject) > 200 then
    raise exception 'a subject of up to 200 characters is required' using errcode = '22023';
  end if;
  if v_body = '' or char_length(v_body) > 5000 then
    raise exception 'a message of up to 5000 characters is required' using errcode = '22023';
  end if;

  -- At most ten bulk sends an hour per person, whatever route they came by.
  if not rush.check_rate_limit('board-message:' || rush.actor_id()::text) then
    raise exception 'You have sent several bulk messages recently. Wait a while and try again.'
      using errcode = 'P0001', hint = 'RATE_LIMITED';
  end if;

  select array_agg(a.id order by a.id) into v_ids
  from rush.applications a
  where a.cycle_id = p_cycle_id and a.status::text = any (p_statuses);
  if coalesce(array_length(v_ids, 1), 0) > 300 then
    raise exception 'More than 300 recipients matched. Narrow the selection.' using errcode = 'P0001';
  end if;

  v_event := rush.kernel_emit(p_command_id, 'board.message.send', 'cycle', p_cycle_id, 'board_message.queued',
    jsonb_build_object('recipients', coalesce(array_length(v_ids, 1), 0), 'statuses', to_jsonb(p_statuses)),
    p_cycle_id);
  foreach v_id in array coalesce(v_ids, '{}'::text[]) loop
    perform rush.job_enqueue('mail.board_message',
      jsonb_build_object('application_id', v_id, 'cycle_id', p_cycle_id, 'subject', v_subject, 'body', v_body),
      now(), 'board-message:' || p_command_id || ':' || v_id, 8, v_event);
    v_count := v_count + 1;
  end loop;

  v_result := jsonb_build_object('queued', v_count);
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_send_board_message"(uuid, text, text[], text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_send_board_message"(uuid, text, text[], text, text) FROM PUBLIC;
