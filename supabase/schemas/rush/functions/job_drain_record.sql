CREATE OR REPLACE FUNCTION rush.job_drain_record (
  p_started_at timestamp with time zone,
  p_claimed    integer                  DEFAULT 0,
  p_done       integer                  DEFAULT 0,
  p_retried    integer                  DEFAULT 0,
  p_dead       integer                  DEFAULT 0,
  p_lost       integer                  DEFAULT 0,
  p_error      text                     DEFAULT NULL::text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_pruned timestamptz;
begin
  update rush.job_drain_state
  set last_run_at = now(),
      last_success_at = case when p_error is null then now() else last_success_at end,
      last_error = case when p_error is null then null else left(p_error, 300) end
  where singleton
  returning last_pruned_at into v_pruned;
  if coalesce(p_claimed, 0) > 0 or p_error is not null then
    insert into rush.job_drain_run (started_at, claimed, done, retried, dead, lost, error)
    values (coalesce(p_started_at, now()), coalesce(p_claimed, 0), coalesce(p_done, 0), coalesce(p_retried, 0),
            coalesce(p_dead, 0), coalesce(p_lost, 0), left(p_error, 300));
  end if;
  if v_pruned is null or v_pruned < now() - interval '1 day' then
    delete from rush.job where status = 'DONE' and finished_at < now() - interval '30 days';
    -- A DEAD job's payload can hold recipient addresses and message text. After 30
    -- days keep the row (id, kind, attempts, timestamps, a redacted error summary,
    -- and the ids a mail job needs to be re-queued from its ledger row) and drop the
    -- rest. A scrubbed board message or reminder can no longer be retried.
    update rush.job
    set payload = jsonb_build_object('scrubbed', true)
        || case when payload ? 'cycle_id' then jsonb_build_object('cycle_id', payload -> 'cycle_id') else '{}'::jsonb end
        || case when payload ? 'notification_id' then jsonb_build_object('notification_id', payload -> 'notification_id') else '{}'::jsonb end,
        last_error = rush.job_error_summary(last_error)
    where status = 'DEAD' and finished_at < now() - interval '30 days' and not (payload ? 'scrubbed');
    -- Command receipts only exist to replay a retry. Nothing replays after 30 days.
    delete from rush.command_receipts where created_at < now() - interval '30 days';
    delete from rush.job_drain_run where finished_at < now() - interval '14 days';
    update rush.job_drain_state set last_pruned_at = now() where singleton;
  end if;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_drain_record"(timestamp WITH time zone, integer, integer, integer, integer, integer, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."job_drain_record"(timestamp WITH time zone, integer, integer, integer, integer, integer, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_drain_record(timestamp with time zone, integer, integer, integer, integer, integer, text) FROM authenticated;
