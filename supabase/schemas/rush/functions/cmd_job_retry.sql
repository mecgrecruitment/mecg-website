CREATE OR REPLACE FUNCTION rush.cmd_job_retry (
  p_command_id uuid,
  p_job_id     uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_replay jsonb;
  v_job rush.job%rowtype;
  v_cycle text;
  v_event bigint;
  v_result jsonb;
begin
  v_replay := rush.kernel_begin(p_command_id, 'job.retry', rush.kernel_input_hash(jsonb_build_array(p_job_id)));
  if v_replay is not null then return v_replay; end if;

  select * into v_job from rush.job where id = p_job_id for update;
  v_cycle := v_job.payload->>'cycle_id';
  if v_job.id is null
     or (v_cycle is not null and not rush.authz_has('MANAGE_CYCLE', v_cycle))
     or (v_cycle is null and not rush.is_current_owner()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_job.status <> 'DEAD' then
    raise exception 'Only failed jobs can be retried.' using errcode = 'P0001';
  end if;
  if not rush.job_requeue(v_job.id) then
    raise exception 'This job is too old to retry: its data was removed.' using errcode = 'P0001';
  end if;
  v_event := rush.kernel_emit(p_command_id, 'job.retry', 'job', v_job.id::text, 'job.retried',
    jsonb_build_object('kind', v_job.kind, 'attempts', v_job.attempts,
                       'error', rush.job_error_category(v_job.last_error)),
    v_cycle);
  v_result := jsonb_build_object('jobId', v_job.id, 'status', 'QUEUED');
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cmd_job_retry"(uuid, uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_job_retry"(uuid, uuid) FROM PUBLIC;
